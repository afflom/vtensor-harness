// A Step is a typed, position-local description of changes to causal
// state, scoped by paths::Paths to an exact predecessor and token. Never
// serialize machine addresses or turn an observed score into a state key.
include!("../.local/system/machine.rs");
pub struct Step {
    stages: Vec<Change>,
    conditioning: Vec<V>,
}
impl Step {
    fn new() -> Self {
        Self {
            stages: Vec::with_capacity(STAGES.len()),
            conditioning: Vec::with_capacity(EMBEDDING_LAYERS.len()),
        }
    }
}
// The replay compiler supplies the exact parent-bound operands for this
// provider call. No attention state or token lookup is visible here.
fn restore_delta(
    f: &mut Frontier<'_>,
    s: &mut State,
    keys: &[f32],
    decays: &[f32],
    corrections: &[f32],
) {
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
        let room = budget(f.db, workspace.saturating_mul(count), self.paths.bytes);
        let take = count.min(room / self.charge);
        f.history_charge += take * self.charge;
        f.capture = (0..take).map(|_| Step::new()).collect();
    }
    fn confirm(&mut self, f: &mut Frontier<'_>, ids: &[usize], terminal: Option<&V>, ticks: u64) {
        let Some(mut parent) = self.tip else { return };
        if ids.is_empty() {
            return;
        }
        let space = budget(f.db, f.reserve, 0);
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
