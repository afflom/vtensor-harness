use super::*;
include!("../.local/system/workloads.rs");

// These borrows are the linear state edge. No stage or temporary can
// outlive the request that owns its hidden rows and causal state.
struct StageFrame<'a> {
    hidden: &'a mut [V],
    state: &'a mut State,
    history: &'a [usize],
    outputs: usize,
}

use half::f16;
use prism_products::{ops, provider::Operation};

#[allow(unused_parens)]
#[path = "../.local/system/arithmetic.rs"]
mod law;
use crate::vtensor_vector_swiglu;
use law::gain as sig;
use prism_products::dispatch::reduce;
#[derive(Debug)]
enum BackendError {
    InvalidTensor,
}
impl BackendError {
    fn overflow<T>(_: T) -> Self {
        Self::InvalidTensor
    }
}
include!("../.local/vector.rs");
fn activate(x: &mut [f32], up: Option<&[f32]>) {
    let (blocks, rem) = x.as_chunks_mut::<VECTOR>();
    assert!(rem.is_empty());
    for (i, block) in blocks.iter_mut().enumerate() {
        *block = if let Some(u) = up {
            map_vector::<0>(*block, u.as_chunks::<VECTOR>().0[i])
        } else {
            map_vector::<1>(*block, [1.; VECTOR])
        }
        .unwrap()
    }
}
fn scale(n: usize) -> f32 {
    law::scale(n as f64)
}
fn norm(x: &[f32], n: usize, w: &[f32], l2: bool, db: &mut Store) -> V {
    assert_eq!(x.len() % n, 0);
    assert!(w.len() == n || w.len() == x.len() || w.is_empty());
    let mut y = vec![0.; x.len()];
    for (j, row) in x.chunks_exact(n).enumerate() {
        let dest = &mut y[j * n..][..n];
        db.engine
            .compute(Operation::Rms {
                input: row,
                epsilon: if l2 {
                    law::normalize(EPSILON, n as f32)
                } else {
                    EPSILON
                },
                output: dest,
            })
            .unwrap();
        for (i, v) in dest.iter_mut().enumerate() {
            let factor = if l2 {
                law::unit_norm(n as f32)
            } else {
                w[(j * n + i) % w.len()]
            };
            *v = law::product(*v, factor);
        }
    }
    y
}
fn conv(history: &mut Vec<V>, raw: V, w: &[f32], stride: usize) -> V {
    let width = raw.len();
    let taps = w.len() / width;
    history.push(raw);
    let mut out = vec![0.; width];
    for j in 0..taps {
        let lag = (taps - j - 1) * stride;
        if lag < history.len() {
            for (i, &v) in history[history.len() - lag - 1].iter().enumerate() {
                out[i] = law::accumulate(out[i], v, w[i * taps + j])
            }
        }
    }
    if history.len() > (taps - 1) * stride {
        history.remove(0);
    }
    activate(&mut out, None);
    out
}
fn scatter(x: &mut [f32], y: &[f32], g: &[f32]) {
    assert_eq!(x.len(), y.len() * g.len());
    for (row, &a) in x.chunks_mut(y.len()).zip(g) {
        let factor = law::inject(a);
        for (v, &b) in row.iter_mut().zip(y) {
            *v = law::accumulate(*v, factor, b)
        }
    }
}

type WorkingSet = ports::Region<{ BINDINGS[0].len() }>;
#[inline]
fn binding(region: &WorkingSet, layer: Option<usize>, role: Port) -> Weight {
    LINKED[region.resolve(&BINDINGS[layer.unwrap_or(LAYERS)], role)]
}

struct Layer<'a, 'b>(&'a mut Frontier<'b>, Option<usize>, &'static WorkingSet);
fn packets(xs: &[V]) -> Vec<Packet<'_>> {
    xs.iter().map(|x| Packet::new(x)).collect()
}
fn refs<'a>(xs: &'a [Packet<'a>]) -> Vec<&'a Packet<'a>> {
    xs.iter().collect()
}
#[derive(Default)]
pub struct State {
    memory: V,
    history: Vec<V>,
    ple: Vec<V>,
    kv: context::History,
    pool: context::Index,
    partial: V,
}
impl Layer<'_, '_> {
    fn w(&self, port: Port) -> Weight {
        binding(self.2, self.1, port)
    }
    fn param(&mut self, name: Port) -> alloc::rc::Rc<[f32]> {
        let w = self.w(name);
        if let Some(value) = self.0.db.params.get(&w.off) {
            self.0.db.receipt.params += 1;
            return value.clone();
        }
        let value: alloc::rc::Rc<[f32]> = w.get(self.0.db, None).into();
        self.0.db.params.insert(w.off, value.clone());
        value
    }

    fn together<const N: usize>(&mut self, ports: [Port; N], src: &[&Packet<'_>]) -> [Vec<V>; N] {
        let weights = ports.map(|port| self.w(port));
        let plan = self
            .0
            .plan(weights, demand::Selection::DENSE, [Some(src); N]);
        self.0.apply(plan, src)
    }
    fn project(&mut self, port: Port, src: &[&Packet<'_>]) -> Vec<V> {
        let [result] = self.together([port], src);
        result
    }
    fn mat(&mut self, name: Port, x: &[V]) -> Vec<V> {
        self.project(name, &refs(&packets(x)))
    }
    fn mix(&mut self, x: &[V], [normal, down, up]: [Port; 3]) -> (Vec<V>, Vec<V>) {
        let w = self.param(normal);
        let normalized: Vec<V> = x
            .iter()
            .map(|row| norm(row, H, &w, false, self.0.db))
            .collect();
        let mut low = self.mat(down, &normalized);
        let mut injections = Vec::with_capacity(x.len());
        for row in &mut low {
            for v in row.iter_mut() {
                *v = law::normalize(*v, STREAMS as f32)
            }
            injections.push(row.split_off(LO));
            activate(row, None);
        }
        let gates = self.mat(up, &low);
        let ys = normalized
            .iter()
            .zip(gates)
            .map(|(a, gate)| {
                let mut y = vec![0.; H];
                self.0
                    .db
                    .engine
                    .compute(Operation::Hyper {
                        input: a,
                        weights: &gate,
                        gated: true,
                        scale: law::reciprocal(STREAMS as f32),
                        output: &mut y,
                    })
                    .unwrap();
                y
            })
            .collect();
        (ys, injections)
    }
    fn condition(&mut self, xs: &mut [V], tokens: &[usize], state: &mut State) {
        let table = binding(self.2, None, Port::per_layer_token_embd);
        let mut indices = Vec::new();
        for last in tokens.len() - xs.len()..tokens.len() {
            let tokens = &tokens[..=last];
            let mut hash = 0usize;
            let mut cut = false;
            for j in 0..EMBEDDING_NGRAM {
                let token = tokens.iter().rev().nth(j).copied().unwrap_or(EMBEDDING_EOS);
                cut |= j > 0 && token == EMBEDDING_EOS;
                hash ^= (if cut { EMBEDDING_EOS } else { token })
                    .wrapping_mul(EMBEDDING_MULTIPLIERS[j]);
                if j == 0 {
                    continue;
                }
                for head in 0..EMBEDDING_PERORDER {
                    let k = (j - 1) * EMBEDDING_PERORDER + head;
                    let id = hash % EMBEDDING_BUCKETS[k] + EMBEDDING_OFFSETS[k];
                    indices.push(id)
                }
            }
        }
        let rows = self.0.table(table, &indices);
        let embeddings: Vec<V> = rows
            .chunks_exact(EMBEDDING_BUCKETS.len())
            .map(|a| a.concat())
            .collect();
        assert_eq!(embeddings.len(), xs.len());
        let inputs = packets(&embeddings);
        let [keys, values] = self.together([Port::ple_key, Port::ple_value], &refs(&inputs));
        for (pos, ((x, key), value)) in xs.iter_mut().zip(keys).zip(values).enumerate() {
            let k = norm(&key, H, &self.param(Port::ple_norm_key), false, self.0.db);
            let q = norm(x, H, &self.param(Port::ple_norm_query), false, self.0.db);
            let mut y = V::with_capacity(x.len());
            for (a, b) in k.chunks_exact(H).zip(q.chunks_exact(H)) {
                let s = law::product(
                    reduce::narrow(
                        a.iter()
                            .zip(b)
                            .fold(0.0_f64, |total, (&v, &w)| reduce::wide(total, v, w)),
                    ),
                    scale(H),
                );
                let beta = law::conditioning(s);
                y.extend(value.iter().map(|&v| law::product(v, beta)))
            }
            let a = norm(&y, H, &self.param(Port::ple_norm_conv), false, self.0.db);
            if let Some(step) = self.0.capture.get_mut(pos) {
                step.conditioning.push(a.clone());
            }
            let branch = conv(
                &mut state.ple,
                a,
                &self.param(Port::ple_conv1d),
                EMBEDDING_NGRAM,
            );
            for i in 0..x.len() {
                x[i] = law::pool(x[i], law::pool(y[i], branch[i]))
            }
        }
    }
    fn recurrent(&mut self, xs: &[V], s: &mut State, skip: usize) -> Vec<V> {
        let p = packets(xs);
        let [raw, gates] = self.together([Port::attn_qkv_gate, Port::ssm_beta_alpha], &refs(&p));
        let mut results = Vec::with_capacity(xs.len() - skip);
        for (i, (mut raw, gates)) in raw.into_iter().zip(gates).enumerate() {
            let band = GROUPS * D;
            let z = raw.split_off(band * 2 + INNER);

            let bias = self.param(Port::ssm_dt_bias);
            let a = self.param(Port::ssm_a);
            let snapshot = self.0.capture.get(i).map(|_| raw.clone());
            let c = conv(&mut s.history, raw, &self.param(Port::ssm_conv1d), 1);
            let qk = norm(&c[..band * 2], D, &[], true, self.0.db);
            let v = &c[band * 2..];
            // Empty memory is the decoder's proof of the additive identity.
            // A live or restored predecessor always takes the full update.
            let initial = s.memory.is_empty();
            s.memory.resize(INNER * D, 0.);
            let mut out = (i >= skip).then(|| vec![0.; INNER]);
            let mut recorded = snapshot
                .as_ref()
                .map(|_| (vec![0.; HEADS], vec![0.; INNER]));
            let mut scratch = [0.; HEADS];
            let logs: [f32; HEADS] =
                core::array::from_fn(|h| law::decay(gates[HEADS + h], bias[h], a[h]));
            let mut memory = s.memory.chunks_exact_mut(D * D);
            let mut outputs = out.as_mut().map(|y| y.chunks_exact_mut(D));
            let (decay, mut corrections) = match &mut recorded {
                Some((decays, values)) => (decays.as_mut_slice(), Some(values.chunks_exact_mut(D))),
                None => (scratch.as_mut_slice(), None),
            };
            let mut decay = decay.chunks_exact_mut(1);
            let heads: [Operation<'_>; HEADS] = core::array::from_fn(|h| {
                let start = (h % GROUPS) * D;
                let step = ops::Delta {
                    key: &qk[band + start..][..D],
                    value: &v[h * D..][..D],
                    log_decay: &logs[h..=h],
                    gain: sig(gates[h]),
                };
                let state = memory.next().unwrap();
                let decay = decay.next().unwrap();
                let projection = outputs
                    .as_mut()
                    .map(|rows| (&qk[start..][..D], rows.next().unwrap()));
                let correction = corrections.as_mut().map(|rows| rows.next().unwrap());
                if initial {
                    Operation::InitialDelta {
                        step,
                        state,
                        decay,
                        projection,
                        corrections: correction,
                    }
                } else if let Some(corrections) = correction {
                    Operation::RecordDelta {
                        step,
                        state,
                        decay,
                        projection,
                        corrections,
                    }
                } else {
                    Operation::Delta {
                        step,
                        state,
                        scratch: decay,
                        projection,
                    }
                }
            });
            self.0.db.delta_frame(heads);
            if initial {
                self.0.db.receipt.initial_rows += INNER;
            }
            if let Some(raw) = snapshot {
                let (decays, corrections) = recorded.unwrap();
                self.0.db.receipt.captured_rows += corrections.len();
                self.0.capture[i].stages.push(Change::Delta {
                    raw,
                    keys: qk[band..].to_vec(),
                    corrections,
                    decays,
                });
            }
            let Some(out) = out else { continue };
            let mut y = norm(&out, D, &self.param(Port::ssm_norm), false, self.0.db);
            for (v, g) in y.iter_mut().zip(z) {
                *v = law::gate(*v, g)
            }

            results.push(y);
        }
        if results.is_empty() {
            return results;
        }
        self.mat(Port::ssm_out, &results)
    }
    fn visible(&mut self, raw: &[f32], query: Option<V>, s: &mut State, pos: usize, observe: bool) {
        let layer = self.1.unwrap();
        let group = COMPRESSION[layer];
        if group == 0 {
            return;
        }
        let keep = ATTENTION_TOP / group;
        s.partial.resize(ATTENTION_IDX, 0.);
        for (v, &r) in s.partial.iter_mut().zip(raw) {
            *v = law::pool(*v, r)
        }
        if (pos + 1) % group == 0 {
            for v in &mut s.partial {
                *v = law::normalize(*v, group as f32)
            }
            let mut pooled = norm(
                &s.partial,
                ATTENTION_IDX,
                &self.param(Port::indexer_k_norm),
                false,
                self.0.db,
            );
            rotate(&mut pooled, ATTENTION_IDX, pos + 1 - group);
            s.pool.push(
                &mut self.0.db.archive,
                self.1.unwrap(),
                ATTENTION_TOP / group,
                pooled,
            );
            s.partial.clear();
        }
        if s.pool.len() <= keep {
            return;
        }
        let q = if observe {
            let mut q = norm(
                &query.expect("unplanned index query"),
                ATTENTION_IDX,
                &self.param(Port::indexer_q_norm),
                false,
                self.0.db,
            );
            rotate(&mut q, ATTENTION_IDX, pos);
            Some(q)
        } else {
            None
        };
        s.pool.resolve(
            &mut self.0.db.archive,
            layer,
            &mut s.kv,
            q.as_deref(),
            scale(ATTENTION_IDX),
        );
    }

    fn attention(&mut self, xs: &[V], s: &mut State, first: usize, skip: usize) -> Vec<V> {
        let d = ATTENTION_D;
        let p = packets(xs);
        let src = refs(&p);
        // K and V belong to history. Q only serves live output positions.
        let [raw, keys, values] = if skip == 0 {
            self.together([Port::attn_q, Port::attn_k, Port::attn_v], &src)
        } else {
            let raw = if skip == src.len() {
                Vec::new()
            } else {
                self.project(Port::attn_q, &src[skip..])
            };
            let [keys, values] = self.together([Port::attn_k, Port::attn_v], &src);
            [raw, keys, values]
        };
        let mut output_queries = raw.into_iter();
        let group = COMPRESSION[self.1.unwrap()];
        let mut index_keys = if group != 0 {
            self.project(Port::indexer_k_proj, &src)
        } else {
            Vec::new()
        }
        .into_iter();
        let sparse = selection::query_start(first, src.len(), skip, group, ATTENTION_TOP);
        let mut queries = if sparse == src.len() {
            Vec::new()
        } else {
            self.project(Port::indexer_q_proj, &src[sparse..])
        }
        .into_iter();
        assert_eq!(first, s.kv.count);
        let mut results = Vec::with_capacity(xs.len() - skip);
        for (offset, (key, value)) in keys.into_iter().zip(values).enumerate() {
            let pos = first + offset;
            let mut k = norm(&key, d, &self.param(Port::attn_k_norm), false, self.0.db);
            rotate(&mut k, d, pos);
            s.kv.push(
                group.max(1),
                &k.into_iter().map(f16::from_f32).collect::<Vec<_>>(),
                &value.into_iter().map(f16::from_f32).collect::<Vec<_>>(),
            );
            let index = if group == 0 {
                Vec::new()
            } else {
                index_keys.next().unwrap()
            };
            let query = (offset >= sparse).then(|| queries.next().unwrap());
            if let Some(step) = self.0.capture.get_mut(offset) {
                let (k, v) = s.kv.row(group.max(1), pos);
                step.stages.push(Change::Attention {
                    row: [k, v].concat(),
                    index: index.clone(),
                });
            }
            self.visible(&index, query, s, pos, offset >= skip);
            if offset < skip {
                continue;
            }
            let raw = output_queries.next().unwrap();
            let mut query = V::new();
            let mut gate = V::new();
            for pair in raw.chunks_exact(d * 2) {
                query.extend_from_slice(&pair[..d]);
                gate.extend_from_slice(&pair[d..])
            }
            let mut q = norm(&query, d, &self.param(Port::attn_q_norm), false, self.0.db);
            rotate(&mut q, d, pos);
            let mut y = vec![0.; q.len()];
            let mut pivots = [f32::NEG_INFINITY; ATTENTION_HEADS];
            let mut masses = [0.0f32; ATTENTION_HEADS];
            let factor = scale(d);
            // Visit each live row once, preserving every head's original
            // sequence of rounded updates without building a position list.
            for (k, v) in s.kv.rows() {
                for h in 0..ATTENTION_HEADS {
                    let start = h * ATTENTION_GROUPS / ATTENTION_HEADS * d;
                    let a = &q[h * d..][..d];
                    let row = &mut y[h * d..][..d];
                    let pivot = pivots[h];
                    let mass = masses[h];
                    let key = &k[start..][..d];
                    let value = &v[start..][..d];
                    let sum = a
                        .iter()
                        .zip(key)
                        .fold(0.0_f64, |total, (&x, y)| reduce::wide(total, x, y.to_f32()));
                    let score = law::product(reduce::narrow(sum), factor);
                    let w = if mass == 0. {
                        0.
                    } else {
                        law::attenuation(pivot, score)
                    };
                    let (prior, new) = if score > pivot {
                        pivots[h] = score;
                        (w, 1.)
                    } else {
                        (1., w)
                    };
                    masses[h] = law::mass(mass, prior, new);
                    for (v, b) in row.iter_mut().zip(value) {
                        *v = law::attend(*v, prior, b.to_f32(), new)
                    }
                }
            }
            for (h, (row, mass)) in y.chunks_exact_mut(d).zip(masses).enumerate() {
                for (i, v) in row.iter_mut().enumerate() {
                    *v = law::attention_output(*v, mass, gate[h * d + i])
                }
            }

            results.push(y);
        }
        assert!(queries.next().is_none() && index_keys.next().is_none());
        assert!(output_queries.next().is_none());
        if results.is_empty() {
            return results;
        }
        self.mat(Port::attn_output, &results)
    }
    fn expert_plan(&mut self, ports: [Port; 3], selection: demand::Selection) -> [Operand; 3] {
        // The mixture cache has already resolved every hit. No private
        // projection can independently satisfy or cancel this demand.
        assert!(self.0.composing);
        let weights = ports.map(|p| binding(EXPERT_INPUT, self.1, p));
        self.0.plan(weights, selection, [None; 3])
    }
    fn paired_projection(
        &mut self,
        (src, [gate, up, down]): (&[&Packet<'_>], [Operand; 3]),
    ) -> (Vec<V>, Vec<V>, Operand) {
        let [g, u] = self.0.apply([gate, up], src);
        (g, u, down)
    }
    fn gated_product(&mut self, mut g: Vec<V>, u: Vec<V>) -> Vec<V> {
        assert_eq!(g.len(), u.len());
        for (a, b) in g.iter_mut().zip(u) {
            activate(a, Some(&b))
        }
        g
    }
    fn down_projection(&mut self, down: Operand, g: Vec<V>) -> Vec<V> {
        let [out] = self.0.apply([down], &refs(&packets(&g)));
        out
    }
    fn feed(&mut self, xs: Vec<V>) -> Vec<V> {
        // Routing, expert projections and the shared contribution depend
        // only on this position's input. No causal state lives in this region.
        let layer = self.1.unwrap();
        let scope = self.2;
        // Feed owns these vectors. Move their allocations into the dense
        // keys directly instead of copying each row through a second packet.
        let keys: Vec<_> = xs
            .into_iter()
            .map(|x| {
                assert!(x.iter().all(|v| v.is_finite()));
                Key::Dense(Shared::new(x))
            })
            .collect();
        let part = demand::Partition::new(keys.iter());
        let owners: Vec<_> = part.owners.iter().map(|&i| &keys[i]).collect();
        part.expand(
            self.0
                .resolve(Operator::Mixture(layer), &owners, H, 0, |f, missing| {
                    let inputs: Vec<_> = missing
                        .iter()
                        .map(|key| match key {
                            Key::Dense(x) => Packet::new(x),
                            _ => unreachable!(),
                        })
                        .collect();
                    // Only the final mixed vector escapes this scope. Its private
                    // intermediates have no outside consumers or independent rent.
                    f.composing = true;
                    let out = Layer(f, Some(layer), scope).mixture(&refs(&inputs));
                    f.composing = false;
                    out
                }),
        )
    }
    fn mixture(&mut self, inputs: &[&Packet<'_>]) -> Vec<V> {
        let routing = self.project(Port::ffn_gate_inp, inputs);
        let mut selections = Vec::with_capacity(inputs.len());
        let mut gains = Vec::with_capacity(inputs.len());
        for mut scores in routing {
            let max = scores.iter().copied().fold(f32::NEG_INFINITY, law::maximum);
            for v in &mut scores {
                *v = law::route(*v, max)
            }
            let factor = law::inverse_mass(scores.iter().copied().fold(-0.0, law::sum));
            for v in &mut scores {
                *v = law::product(*v, factor)
            }
            let ids = selection::ranked(&scores, SLOT);
            let total = law::selected_mass(ids.iter().map(|&id| scores[id]).fold(-0.0, law::sum));

            gains.push(
                ids.iter()
                    .map(|&id| law::normalize(scores[id], total))
                    .collect::<V>(),
            );
            selections.push(ids);
        }
        let routes = demand::Routes::new(&selections, EXPERT).prepare(|expert| {
            self.expert_plan(
                [Port::ffn_gate_exps, Port::ffn_up_exps, Port::ffn_down_exps],
                expert,
            )
        });
        #[cfg(target_os = "none")]
        self.0
            .db
            .realize(routes.plans().flatten().map(|op| op.weight), self.0.reserve);
        let terms = routes.apply(|plan, uses| {
            let active: Vec<_> = uses.iter().map(|&(pos, _)| inputs[pos]).collect();
            expert_output!(self, (active.as_slice(), plan))
        });
        #[cfg(target_os = "none")]
        self.0.db.end_schedule();
        let gate = self.project(Port::ffn_gate_inp_shexp, inputs);
        let plan = self.expert_plan(
            [
                Port::ffn_gate_shexp,
                Port::ffn_up_shexp,
                Port::ffn_down_shexp,
            ],
            demand::Selection::DENSE,
        );
        let shared = expert_output!(self, (inputs, plan));
        terms
            .into_iter()
            .zip(gains)
            .zip(shared.into_iter().zip(gate))
            .map(|((parts, gains), (last, g))| {
                let mut y = vec![0.; H];
                for (term, gain) in parts
                    .into_iter()
                    .zip(gains)
                    .chain(core::iter::once((last, sig(g[0]))))
                {
                    for (v, a) in y.iter_mut().zip(term) {
                        *v = law::accumulate(*v, a, gain)
                    }
                }
                y
            })
            .collect()
    }
    fn step(
        host: (&mut Frontier<'_>, Option<usize>),
        hidden: &mut [V],
        state: &mut State,
        history: &[usize],
        outputs: usize,
    ) {
        let frame = StageFrame {
            hidden,
            state,
            history,
            outputs,
        };
        if outputs == 0 {
            let _ = state_only!(host, frame);
        } else {
            stage_output!(host, frame);
        }
    }
    fn prepare_attention<'a>(&mut self, frame: StageFrame<'a>) -> (StageFrame<'a>, Vec<V>, Vec<V>) {
        if STAGES[self.1.unwrap()].1 {
            self.condition(frame.hidden, frame.history, frame.state)
        }
        let (x, gates) = self.mix(
            frame.hidden,
            [
                Port::hc_attn_norm,
                Port::hc_attn_down_inject,
                Port::hc_attn_up,
            ],
        );
        (frame, x, gates)
    }
    fn advance_state<'a>(&mut self, frame: StageFrame<'a>, x: Vec<V>) -> (StageFrame<'a>, Vec<V>) {
        let skip = frame.hidden.len().checked_sub(frame.outputs).unwrap();
        let ys = if STAGES[self.1.unwrap()].2 {
            self.recurrent(&x, frame.state, skip)
        } else {
            self.attention(
                &x,
                frame.state,
                frame.history.len() - frame.hidden.len(),
                skip,
            )
        };
        assert_eq!(ys.len(), frame.outputs);
        self.0.db.receipt.omitted += skip;
        (frame, ys)
    }
    fn apply_attention<'a>(
        &mut self,
        frame: StageFrame<'a>,
        ys: Vec<V>,
        gates: Vec<V>,
    ) -> &'a mut [V] {
        let skip = frame.hidden.len() - frame.outputs;
        assert_eq!(gates.len(), frame.hidden.len());
        let hidden = &mut frame.hidden[skip..];
        for ((h, y), g) in hidden.iter_mut().zip(ys).zip(gates.into_iter().skip(skip)) {
            scatter(h, &y, &g)
        }
        hidden
    }
    fn prepare_feed<'a>(&mut self, hidden: &'a mut [V]) -> (&'a mut [V], Vec<V>, Vec<V>) {
        let (x, gates) = self.mix(
            hidden,
            [Port::hc_ffn_norm, Port::hc_ffn_down_inject, Port::hc_ffn_up],
        );
        (hidden, x, gates)
    }
    fn apply_feed(&mut self, hidden: &mut [V], ys: Vec<V>, gates: Vec<V>) {
        assert_eq!(ys.len(), hidden.len());
        assert_eq!(gates.len(), hidden.len());
        for ((h, y), g) in hidden.iter_mut().zip(ys).zip(gates) {
            scatter(h, &y, &g)
        }
    }
}
fn rotate(x: &mut [f32], width: usize, pos: usize) {
    let r = ATTENTION_ROTARY;
    let ratio = law::frequency(ATTENTION_THETA as f64, r as f64);
    let mut theta = pos as f32;
    for j in 0..r / 2 {
        let (s, c) = crate::math::rotation(theta);
        theta = law::product(theta, ratio);
        for block in x.chunks_exact_mut(width) {
            let (a, b) = (block[j], block[j + r / 2]);
            block[j] = law::rotary_real(a, b, c, s);
            block[j + r / 2] = law::rotary_imag(a, b, c, s);
        }
    }
}
include!("transition.rs");
pub struct Sequence {
    // Input to the vocabulary projection at the current causal boundary.
    // Never serialized. A restored session advances from its pending tokens.
    readout: Option<V>,
    states: Vec<State>,
    pub history: Vec<usize>,
}
impl Sequence {
    pub fn new() -> Self {
        Self {
            readout: None,
            states: (0..STAGES.len()).map(|_| State::default()).collect(),
            history: Vec::new(),
        }
    }

    // At each layer all projections share the same pending positions.
    // State transitions within the layer remain ordered by causal position.
    fn advance(&mut self, f: &mut Frontier<'_>, first: usize, predict: bool) -> Option<V> {
        assert!(first < self.history.len() && self.history.len() <= CONTEXT);
        let per_position = if predict {
            OBSERVE_WORKSPACE
        } else {
            ADVANCE_WORKSPACE
        };
        f.reserve = per_position.saturating_mul(self.history.len() - first);
        f.db.position = first;
        let mut hidden = f.table(
            binding(EMBED, None, Port::token_embd),
            &self.history[first..],
        );
        for h in &mut hidden {
            *h = h.repeat(STREAMS)
        }
        assert_eq!(self.states.len(), STAGES.len());
        for ((i, &(layer, _, _)), state) in STAGES.iter().enumerate().zip(self.states.iter_mut()) {
            assert_eq!(i, layer);
            let outputs = if i + 1 == STAGES.len() {
                usize::from(predict)
            } else {
                hidden.len()
            };
            Layer::step((f, Some(i)), &mut hidden, state, &self.history, outputs);
        }
        f.db.position = self.history.len() - 1;
        report!(
            "frontier {}..{} stages {} claims {} fills {}",
            first,
            self.history.len(),
            STAGES.len(),
            f.claims.len(),
            f.db.receipt.fills
        );
        predict.then(|| hidden.pop().unwrap())
    }
    // Raw requests are absolute token sequences. Preserve all state only
    // when the evaluated history is an exact prefix, including generated
    // positions already fed back through the decoder. Never rewind a
    // recurrent state by truncating the token history.
    pub fn complete(
        &mut self,
        db: &mut Store,
        ids: &[usize],
        limit: Option<usize>,
        life: &mut lifecycle::State,
        mut emit: impl FnMut(&[u8]),
    ) -> Result<(usize, usize, bool), &'static str> {
        let available = CONTEXT.checked_sub(ids.len()).ok_or("context exhausted")? + 1;
        let count = limit.unwrap_or(available);
        if ids.is_empty() || count == 0 || count > available {
            return Err("context exhausted");
        }
        let mut paths = core::mem::take(&mut db.paths);
        let live = if ids.starts_with(&self.history) {
            self.history.len()
        } else {
            0
        };
        let path_bytes = paths.bytes;
        let paths::Resolution {
            matched,
            mut tip,
            live: mut anchor,
            readout,
        } = paths.resolve(ids, db.request, live);
        let prior = live.max(matched);
        let added = ids.len() - prior;
        report!("CONTINUATION reused {} added {}", prior, added);
        let mut rebuilt = 0;
        let mut observations = 0;
        let mut input = alloc::borrow::Cow::Borrowed(ids);
        let mut boundary = matched;
        let mut last = None;
        // Resolve each next token from the actual vocabulary projection.
        // Never guess the successor or retain generated text. Delay restoring
        // causal state until an output depends on an unobserved transition.
        if matched == ids.len() && (live != matched || count > 1) {
            let mut next = readout.map(|v| (tip, v));
            while let Some((current, readout)) = next {
                life.step(lifecycle::Event::Dispatch).unwrap();
                let mut f = Frontier::new(db);
                f.history_charge = path_bytes;
                f.db.position = input.len() - 1;
                last = Self::predict(&mut f, readout, input.len(), life, &mut emit);
                observations += 1;
                boundary = input.len();
                tip = current;
                let Some(id) = last else { break };
                if observations == count {
                    break;
                }
                if boundary == self.history.len() {
                    anchor = current;
                }
                input.to_mut().push(id);
                next = paths.terminal(current, id, f.db.request);
            }
        }
        if observations == 0 || (last.is_some() && observations < count) {
            if live == 0
                && !self.history.is_empty()
                && (self.history.len() <= ids.len() || !input.starts_with(&self.history))
            {
                *self = Sequence::new();
                db.archive.cursor = 0;
            }
            if self.history.len() < boundary {
                let started = ticks();
                life.step(lifecycle::Event::Dispatch).unwrap();
                let mut f = Frontier::new(db);
                f.history_charge = path_bytes;
                let start = self.history.len();
                let mut parent = if start == 0 { paths::ROOT } else { anchor };
                for (pos, &token) in input[..boundary].iter().enumerate().skip(start) {
                    let node = paths.get(parent, token).unwrap();
                    f.db.position = pos;
                    node.state
                        .apply(&mut f, &mut self.states, pos, boundary - pos);
                    self.history.push(token);
                    rebuilt += 1;
                    parent = node.id;
                }
                assert_eq!(parent, tip);
                f.db.receipt.replay_ticks += ticks() - started;
                self.readout = None;
                life.step(lifecycle::Event::Confirm).unwrap();
            }
            let start = self.history.len();
            let mut recording = Recording {
                paths: &mut paths,
                tip: (start == boundary).then_some(tip),
                charge: Step::charge(),
            };
            last = self.generate(
                db,
                &input[start..],
                count - observations,
                life,
                emit,
                Some(&mut recording),
            );
        }
        let detached = observations != 0;
        report!("READOUT resolved {}", observations);
        paths.trim(budget(db, context::position_workspace()));
        report!(
            "DEPENDENCIES matched {} reconstructed {} detached {} entries {} bytes {}",
            matched,
            rebuilt,
            detached,
            paths.len(),
            paths.bytes
        );
        db.paths = paths;
        Ok((prior, added, last.is_none()))
    }
    pub fn infer(
        &mut self,
        db: &mut Store,
        ids: &[usize],
        limit: usize,
        life: &mut lifecycle::State,
        emit: impl FnMut(&[u8]),
    ) -> Option<usize> {
        self.generate(db, ids, limit, life, emit, None)
    }
    fn generate(
        &mut self,
        db: &mut Store,
        ids: &[usize],
        limit: usize,
        life: &mut lifecycle::State,
        mut emit: impl FnMut(&[u8]),
        mut recording: Option<&mut Recording<'_>>,
    ) -> Option<usize> {
        use lifecycle::Event;
        assert!(limit > 0 && (!ids.is_empty() || self.readout.is_some()));

        let mut first = self.history.len();
        let end = first.checked_add(ids.len()).unwrap();
        assert!(end <= CONTEXT);
        let mut pending = ids;
        loop {
            if !pending.is_empty() {
                let n = pending.len().min(context::batch());
                let (part, rest) = pending.split_at(n);
                self.history.extend_from_slice(part);
                pending = rest;
            }
            life.step(Event::Dispatch).unwrap();
            let mut f = Frontier::new(db);
            let pos = self.history.len();
            let started = ticks();
            if first < pos {
                if let Some(r) = &recording {
                    r.begin(&mut f, pos - first, pending.is_empty());
                }
                self.readout = None;
                let Some(hidden) = self.advance(&mut f, first, pending.is_empty()) else {
                    life.step(Event::Confirm).unwrap();
                    if let Some(r) = &mut recording {
                        r.confirm(&mut f, &self.history[first..], None, ticks() - started);
                    }
                    first = pos;
                    continue;
                };
                let (mut mixed, _) = Layer(&mut f, None, HEAD).mix(
                    &[hidden],
                    [
                        Port::output_hc_norm,
                        Port::output_hc_down,
                        Port::output_hc_up,
                    ],
                );
                self.readout = Some(mixed.pop().unwrap());
            } else {
                assert!(pending.is_empty() && pos > 0);
                f.db.position = pos - 1;
            }
            let id = Self::predict(&mut f, self.readout.as_ref().unwrap(), pos, life, &mut emit);
            if let Some(r) = &mut recording {
                r.confirm(
                    &mut f,
                    &self.history[first..],
                    self.readout.as_ref(),
                    ticks() - started,
                );
            }
            let id = id?;
            if pos - end + 1 == limit {
                return Some(id);
            }

            first = pos;
            self.history.push(id);
        }
    }
    fn predict(
        f: &mut Frontier<'_>,
        readout: &V,
        pos: usize,
        life: &mut lifecycle::State,
        mut emit: impl FnMut(&[u8]),
    ) -> Option<usize> {
        // Resolve the observed numerical result against the exact encoded
        // activation. A miss evaluates the entire vocabulary in row order.
        let w = binding(PREDICT, None, Port::output);
        let packet = Packet::new(readout);
        let [op] = f.plan([w], demand::Selection::DENSE, [Some(&[&packet])]);
        let key = packet.key(w.fmt, &mut f.db.receipt);
        f.db.receipt.demands += 1;
        f.db.receipt.consumers += 1;
        f.db.receipt.required_bytes += w.len;
        let scores = f
            .resolve(
                Operator::Observation(w.off),
                &[key],
                w.rows,
                w.len,
                |f, inputs| {
                    let logits = f.evaluate(op, inputs).pop().unwrap();
                    let start = ticks();
                    let winner =
                        (1..logits.len()).fold(0, |a, b| if logits[b] > logits[a] { b } else { a });
                    // SAFETY: both admitted targets are little endian. f32 has no
                    // padding and the slice is immutable for the entire hash.
                    #[cfg(target_endian = "little")]
                    let bytes = unsafe {
                        core::slice::from_raw_parts(
                            logits.as_ptr().cast::<u8>(),
                            core::mem::size_of_val(logits.as_slice()),
                        )
                    };
                    #[cfg(target_endian = "big")]
                    let bytes: Vec<u8> = logits.iter().flat_map(|v| v.to_le_bytes()).collect();
                    let digest = *blake3::hash(&bytes).as_bytes();
                    f.db.receipt.reduced += logits.len();
                    f.db.receipt.reduction_ticks += ticks() - start;
                    vec![reuse::Scores {
                        count: logits.len(),
                        winner,
                        digest,
                    }]
                },
            )
            .pop()
            .unwrap();
        assert_eq!(scores.count, lex::count());
        let id = scores.winner;
        life.step(lifecycle::Event::Confirm).unwrap();
        report!(
            "prediction {} token {} scores {} blake3:{} bytes {:?}",
            pos - 1,
            id,
            scores.count,
            blake3::Hash::from(scores.digest).to_hex(),
            lex::piece(id)
        );
        if lex::end(id) {
            return None;
        }
        let piece = lex::piece(id);
        assert!(!piece.is_empty(), "unbound control token {}", id);
        emit(piece);
        Some(id)
    }
}
#[cfg(target_os = "linux")]
impl Sequence {
    pub fn compile(db: &mut Store, life: &mut lifecycle::State) -> Self {
        use lifecycle::Event;
        let mut seq = Sequence::new();
        seq.history = chat::start();
        db.request = 1;
        life.step(Event::Open).unwrap();
        life.step(Event::Dispatch).unwrap();

        assert!(seq.advance(&mut Frontier::new(db), 0, false).is_none());
        life.step(Event::Confirm).unwrap();
        life.step(Event::Finish).unwrap();
        life.step(Event::Idle).unwrap();
        seq
    }
    pub fn serialize(&self) -> Vec<u8> {
        fn number(out: &mut Vec<u8>, n: usize) {
            out.extend(n.to_le_bytes());
        }
        fn floats(out: &mut Vec<u8>, v: &[f32]) {
            number(out, v.len());
            for x in v {
                assert!(x.is_finite());
                out.extend(x.to_le_bytes());
            }
        }
        let mut out = Vec::new();
        out.extend_from_slice(PLAN.as_bytes());
        number(&mut out, self.history.len());
        for &id in &self.history {
            number(&mut out, id);
        }
        for (i, s) in self.states.iter().enumerate() {
            assert!(s.pool.tiles.is_empty());
            floats(&mut out, &s.memory);
            floats(&mut out, &s.partial);
            for vv in [&s.history, &s.ple, &s.pool.tail] {
                number(&mut out, vv.len());
                for v in vv {
                    floats(&mut out, v);
                }
            }
            for key in [true, false] {
                number(&mut out, s.kv.count);
                for pos in 0..s.kv.count {
                    let (k, v) = s.kv.row(COMPRESSION[i].max(1), pos);
                    let row = if key { k } else { v };
                    number(&mut out, row.len());
                    for x in row {
                        assert!(x.is_finite());
                        out.extend(x.to_le_bytes());
                    }
                }
            }
        }
        out
    }
}

// The static prefix owns only system text and the opening user role.
// The firmware authenticates the entire object before reading any lengths.
impl Sequence {
    pub fn restore(mut data: &[u8], identity: &[u8; 32]) -> Self {
        fn take<'a>(data: &mut &'a [u8], n: usize) -> &'a [u8] {
            let (v, rest) = data.split_at(n);
            *data = rest;
            v
        }
        fn num(data: &mut &[u8]) -> usize {
            usize::from_le_bytes(take(data, size_of::<usize>()).try_into().unwrap())
        }
        fn floats(data: &mut &[u8]) -> V {
            let n = num(data);
            let bytes = take(data, n.checked_mul(size_of::<f32>()).unwrap());
            bytes
                .as_chunks::<4>()
                .0
                .iter()
                .map(|b| f32::from_le_bytes(*b))
                .collect()
        }
        assert_eq!(
            blake3::hash(data).as_bytes(),
            identity,
            "unverified system state"
        );
        assert_eq!(take(&mut data, PLAN.len()), PLAN.as_bytes());
        let history = chat::start();
        assert_eq!(num(&mut data), history.len());
        for &id in &history {
            assert_eq!(num(&mut data), id);
        }
        let mut states: Vec<State> = Vec::with_capacity(STAGES.len());
        for &(i, _, recurrent) in STAGES {
            let mut s = State {
                memory: floats(&mut data),
                partial: floats(&mut data),
                ..State::default()
            };
            for rows in [&mut s.history, &mut s.ple, &mut s.pool.tail] {
                for _ in 0..num(&mut data) {
                    rows.push(floats(&mut data));
                }
            }
            let mut vectors = || {
                (0..num(&mut data))
                    .map(|_| {
                        let n = num(&mut data);
                        assert_eq!(n, context::KV);
                        take(&mut data, n * size_of::<f16>())
                            .as_chunks::<2>()
                            .0
                            .iter()
                            .map(|b| f16::from_le_bytes(*b))
                            .collect::<Vec<_>>()
                    })
                    .collect::<Vec<_>>()
            };
            let keys = vectors();
            let values = vectors();
            assert_eq!(keys.len(), values.len());
            assert_eq!(keys.len(), if recurrent { 0 } else { history.len() });
            for (k, v) in keys.iter().zip(values) {
                s.kv.push(COMPRESSION[i].max(1), k, &v)
            }
            states.push(s);
        }
        assert!(data.is_empty());
        Self {
            readout: None,
            history,
            states,
        }
    }
}
#[cfg(target_os = "none")]
include!("session.rs");
