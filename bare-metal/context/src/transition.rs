// A Step is a typed, position-local description of changes to causal
// state, scoped by paths::Paths to an exact predecessor and token. Never
// serialize machine addresses or turn an observed score into a state key.
enum Change {
    Delta {
        raw: V,
        keys: V,
        corrections: V,
        decays: V,
    },
    Attention {
        row: Vec<f16>,
        index: V,
    },
}
pub struct Step {
    stages: Vec<Change>,
    conditioning: Vec<V>,
}
fn bytes<T>(len: usize) -> usize {
    if len == 0 {
        0
    } else {
        (len * size_of::<T>()).next_power_of_two()
    }
}
impl Step {
    fn new() -> Self {
        Self {
            stages: Vec::with_capacity(STAGES.len()),
            conditioning: Vec::with_capacity(EMBEDDING_LAYERS.len()),
        }
    }
    // Upper estimate in board allocator classes. Include a possible terminal
    // activation even for a boundary whose first use is interior to a batch.
    fn charge() -> usize {
        let mut total = bytes::<paths::Node<Step>>(1)
            + bytes::<paths::Rank>(1)
            + bytes::<Change>(STAGES.len())
            + bytes::<V>(EMBEDDING_LAYERS.len())
            + bytes::<f32>(H);
        for &(i, conditional, recurrent) in STAGES {
            if conditional {
                total += bytes::<f32>(H * STREAMS);
            }
            total += if recurrent {
                bytes::<f32>(2 * GROUPS * D + INNER)
                    + bytes::<f32>(GROUPS * D)
                    + bytes::<f32>(INNER)
                    + bytes::<f32>(HEADS)
            } else {
                bytes::<f16>(context::ROW)
                    + if COMPRESSION[i] != 0 {
                        bytes::<f32>(ATTENTION_IDX)
                    } else {
                        0
                    }
            };
        }
        total
    }
    fn check(&self) {
        assert_eq!(self.stages.len(), STAGES.len());
        assert_eq!(self.conditioning.len(), EMBEDDING_LAYERS.len());
        assert!(self.conditioning.iter().all(|v| v.len() == H * STREAMS));
        for (&(i, _, recurrent), change) in STAGES.iter().zip(&self.stages) {
            match change {
                Change::Delta {
                    raw,
                    keys,
                    corrections,
                    decays,
                } => {
                    assert!(recurrent);
                    assert_eq!(
                        (raw.len(), keys.len(), corrections.len(), decays.len()),
                        (2 * GROUPS * D + INNER, GROUPS * D, INNER, HEADS)
                    );
                    assert_eq!(
                        binding(CHECK_DELTA, Some(i), INPUT_RECURRENCE_KERNEL).n,
                        KERNEL
                    );
                }
                Change::Attention { row, index } => {
                    assert!(!recurrent);
                    assert_eq!(row.len(), context::ROW);
                    assert_eq!(
                        index.len(),
                        if COMPRESSION[i] == 0 {
                            0
                        } else {
                            ATTENTION_IDX
                        }
                    );
                }
            }
        }
    }
    // Paths binds this step to its exact parent. The correction already
    // includes the observed dot product on that parent's decayed state.
    fn apply(&self, f: &mut Frontier<'_>, states: &mut [State], pos: usize, remaining: usize) {
        let mut conditioning = self.conditioning.iter();
        for ((&(i, conditional, _), s), effect) in STAGES.iter().zip(states).zip(&self.stages) {
            if conditional {
                remember(
                    &mut s.ple,
                    conditioning.next().unwrap(),
                    (EMBEDDING_KERNEL - 1) * EMBEDDING_NGRAM,
                    remaining,
                );
            }
            match effect {
                Change::Delta {
                    raw,
                    keys,
                    corrections,
                    decays,
                } => {
                    remember(&mut s.history, raw, KERNEL - 1, remaining);
                    s.memory.resize(INNER * D, 0.);
                    let mut memory = s.memory.chunks_exact_mut(D * D);
                    let heads = core::array::from_fn(|h| {
                        let start = (h % GROUPS) * D;
                        Operation::ApplyDelta {
                            state: memory.next().unwrap(),
                            key: &keys[start..][..D],
                            decay: &decays[h..=h],
                            corrections: &corrections[h * D..][..D],
                        }
                    });
                    f.db.delta_frame(heads);
                    f.db.receipt.restored_rows += corrections.len();
                }
                Change::Attention { row, index } => {
                    assert_eq!(s.kv.count, pos);
                    let (k, v) = row.split_at(context::KV);
                    s.kv.push(COMPRESSION[i].max(1), k, v);
                    Layer(f, Some(i), RESTORE).visible(index, None, s, pos, false);
                }
            }
        }
    }
}
fn remember(history: &mut Vec<V>, input: &V, keep: usize, remaining: usize) {
    // Replayed steps read recorded effects, never intermediate taps.
    // Only the final live inputs can reach the next fresh convolution.
    if remaining <= keep {
        if history.len() == keep {
            history.remove(0);
        }
        history.push(input.clone());
    }
}

struct Recording<'a> {
    paths: &'a mut paths::Paths<Step>,
    tip: Option<paths::Prefix>,
    charge: usize,
}
fn budget(db: &Store, reserved: usize) -> usize {
    db.arena
        .discretionary()
        .saturating_sub(reserved)
        .saturating_sub(db.products.charged)
}
impl Recording<'_> {
    fn begin(&self, f: &mut Frontier<'_>, count: usize, predict: bool) {
        f.history_charge = self.paths.bytes;
        if self.tip.is_none() || count == 0 {
            return;
        }
        let workspace = if predict {
            OBSERVE_WORKSPACE
        } else {
            ADVANCE_WORKSPACE
        };
        let room = budget(f.db, workspace.saturating_mul(count)).saturating_sub(self.paths.bytes);
        let take = count.min(room / self.charge);
        f.history_charge += take * self.charge;
        f.capture = (0..take).map(|_| Step::new()).collect();
    }
    fn confirm(&mut self, f: &mut Frontier<'_>, ids: &[usize], terminal: Option<&V>, ticks: u64) {
        let Some(mut parent) = self.tip else { return };
        if ids.is_empty() {
            return;
        }
        let space = budget(f.db, f.reserve);
        let mut confirmed = 0;
        for (offset, (step, &token)) in core::mem::take(&mut f.capture)
            .into_iter()
            .zip(ids)
            .enumerate()
        {
            let exists = self.paths.get(parent, token).is_some();
            if !exists {
                if self.charge > space || !f.db.price.worth(self.charge, ticks / ids.len() as u64) {
                    break;
                }
                self.paths.prune(space - self.charge, Some(f.db.request));
                if self.paths.bytes > space - self.charge {
                    break;
                }
            }
            step.check();
            let readout = if offset + 1 == ids.len() {
                terminal.cloned()
            } else {
                None
            };
            parent = self
                .paths
                .publish(parent, token, step, readout, self.charge, f.db.request);
            confirmed += 1;
        }
        f.history_charge = self.paths.bytes;
        self.tip = (confirmed == ids.len()).then_some(parent);
    }
}
