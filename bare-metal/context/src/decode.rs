use super::*;
use half::f16;
use prism_products::{ops, provider::Operation};

fn sig(x: f32) -> f32 {
    ops::sigmoid(x).unwrap()
}
use crate::vtensor_vector_swiglu;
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
    (1. / libm::sqrt(n as f64)) as f32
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
                epsilon: if l2 { EPSILON / n as f32 } else { EPSILON },
                output: dest,
            })
            .unwrap();
        for (i, v) in dest.iter_mut().enumerate() {
            *v *= if l2 {
                1. / libm::sqrtf(n as f32)
            } else {
                w[(j * n + i) % w.len()]
            };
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
                out[i] += v * w[i * taps + j]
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
        let factor = 2. * sig(a);
        for (v, &b) in row.iter_mut().zip(y) {
            *v += factor * b
        }
    }
}

struct Layer<'a, 'b>(&'a mut Frontier<'b>, Option<usize>);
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
        binding(self.1, port)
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

    fn project(&mut self, port: Port, src: &[&Packet<'_>], id: usize) -> Vec<V> {
        self.0.project(self.w(port), id, src)
    }
    fn mat(&mut self, name: Port, x: &[V]) -> Vec<V> {
        self.project(name, &refs(&packets(x)), 0)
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
                *v /= STREAMS as f32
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
                        scale: 1. / STREAMS as f32,
                        output: &mut y,
                    })
                    .unwrap();
                y
            })
            .collect();
        (ys, injections)
    }
    fn condition(&mut self, xs: &mut [V], tokens: &[usize], state: &mut State) {
        let table = binding(None, Port::per_layer_token_embd);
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
        let keys = self.project(Port::ple_key, &refs(&inputs), 0);
        let values = self.project(Port::ple_value, &refs(&inputs), 0);
        for ((x, key), value) in xs.iter_mut().zip(keys).zip(values) {
            let k = norm(&key, H, &self.param(Port::ple_norm_key), false, self.0.db);
            let q = norm(x, H, &self.param(Port::ple_norm_query), false, self.0.db);
            let mut y = V::with_capacity(x.len());
            for (a, b) in k.chunks_exact(H).zip(q.chunks_exact(H)) {
                let s =
                    a.iter().zip(b).map(|(v, w)| f64::from(v * w)).sum::<f64>() as f32 * scale(H);
                let root = if s == 0. {
                    0.
                } else {
                    libm::sqrtf(s.abs().max(1e-6)).copysign(s)
                };
                let beta = sig(root);
                y.extend(value.iter().map(|v| v * beta))
            }
            let a = norm(&y, H, &self.param(Port::ple_norm_conv), false, self.0.db);
            let branch = conv(
                &mut state.ple,
                a,
                &self.param(Port::ple_conv1d),
                EMBEDDING_NGRAM,
            );
            for i in 0..x.len() {
                x[i] += y[i] + branch[i]
            }
        }
    }
    fn recurrent(&mut self, xs: &[V], s: &mut State) -> Vec<V> {
        let p = packets(xs);
        let raw = self.project(Port::attn_qkv_gate, &refs(&p), 0);
        let gates = self.project(Port::ssm_beta_alpha, &refs(&p), 0);
        let mut results = Vec::with_capacity(xs.len());
        for (mut raw, gates) in raw.into_iter().zip(gates) {
            let band = GROUPS * D;
            let z = raw.split_off(band * 2 + INNER);

            let bias = self.param(Port::ssm_dt_bias);
            let a = self.param(Port::ssm_a);
            let c = conv(&mut s.history, raw, &self.param(Port::ssm_conv1d), 1);
            let qk = norm(&c[..band * 2], D, &[], true, self.0.db);
            let v = &c[band * 2..];
            s.memory.resize(INNER * D, 0.);
            let mut out = vec![0.; INNER];
            for h in 0..HEADS {
                let start = (h % GROUPS) * D;
                let alpha = gates[HEADS + h] + bias[h];
                let plus = crate::math::smooth(alpha);
                let update = ops::Delta {
                    key: &qk[band + start..][..D],
                    value: &v[h * D..][..D],
                    log_decay: &[plus * a[h]],
                    gain: sig(gates[h]),
                };
                self.0
                    .db
                    .engine
                    .compute(Operation::Delta {
                        step: update,
                        state: &mut s.memory[h * D * D..][..D * D],
                        scratch: &mut [0.],
                        projection: Some((&qk[start..][..D], &mut out[h * D..][..D])),
                    })
                    .unwrap();
            }
            let mut y = norm(&out, D, &self.param(Port::ssm_norm), false, self.0.db);
            for (v, g) in y.iter_mut().zip(z) {
                *v *= sig(g)
            }

            results.push(y);
        }
        self.mat(Port::ssm_out, &results)
    }
    fn visible(&mut self, raw: V, query: Option<V>, s: &mut State, pos: usize) -> Vec<usize> {
        let group = COMPRESSION[self.1.unwrap()];
        if group == 0 {
            return (0..=pos).collect();
        }

        s.partial.resize(ATTENTION_IDX, 0.);
        for (v, r) in s.partial.iter_mut().zip(raw) {
            *v += r
        }
        if (pos + 1) % group == 0 {
            for v in &mut s.partial {
                *v /= group as f32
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
        if s.pool.len() <= ATTENTION_TOP / group {
            return (0..=pos).collect();
        }
        let mut q = norm(
            &query.expect("unplanned index query"),
            ATTENTION_IDX,
            &self.param(Port::indexer_q_norm),
            false,
            self.0.db,
        );
        rotate(&mut q, ATTENTION_IDX, pos);
        let mut scores = V::with_capacity(s.pool.len());
        let layer = self.1.unwrap();
        s.pool.visit(&mut self.0.db.archive, layer, |k| {
            scores.push(
                q.chunks_exact(ATTENTION_IDX)
                    .map(|query| {
                        query.iter().zip(k).map(|(a, b)| a * b).sum::<f32>().max(0.)
                            * scale(ATTENTION_IDX)
                    })
                    .sum(),
            )
        });
        let mut ids = selection::selected(&scores, ATTENTION_TOP / group);
        ids.sort_unstable();
        s.kv.select(&mut self.0.db.archive, layer, group, &ids);
        ids.into_iter()
            .flat_map(|i| i * group..(i + 1) * group)
            .chain(s.pool.len() * group..pos + 1)
            .collect()
    }

    fn attention(&mut self, xs: &[V], s: &mut State, first: usize) -> Vec<V> {
        let d = ATTENTION_D;
        let p = packets(xs);
        let src = refs(&p);
        let raw = self.project(Port::attn_q, &src, 0);
        let keys = self.project(Port::attn_k, &src, 0);
        let values = self.project(Port::attn_v, &src, 0);
        let group = COMPRESSION[self.1.unwrap()];
        let mut index_keys = if group != 0 {
            self.project(Port::indexer_k_proj, &src, 0)
        } else {
            Vec::new()
        }
        .into_iter();
        let needed: Vec<_> = src
            .iter()
            .enumerate()
            .filter_map(|(i, &p)| {
                (group != 0 && (first + i + 1) / group > ATTENTION_TOP / group).then_some(p)
            })
            .collect();
        let mut queries = if needed.is_empty() {
            Vec::new()
        } else {
            self.project(Port::indexer_q_proj, &needed, 0)
        }
        .into_iter();
        assert_eq!(first, s.kv.count);
        let mut results = Vec::with_capacity(xs.len());
        for (offset, ((raw, key), value)) in raw.into_iter().zip(keys).zip(values).enumerate() {
            let pos = first + offset;
            let mut query = V::new();
            let mut gate = V::new();
            for pair in raw.chunks_exact(d * 2) {
                query.extend_from_slice(&pair[..d]);
                gate.extend_from_slice(&pair[d..])
            }
            let mut q = norm(&query, d, &self.param(Port::attn_q_norm), false, self.0.db);
            let mut k = norm(&key, d, &self.param(Port::attn_k_norm), false, self.0.db);
            rotate(&mut q, d, pos);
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
            let query = if group != 0 && (pos + 1) / group > ATTENTION_TOP / group {
                queries.next()
            } else {
                None
            };
            let ids = self.visible(index, query, s, pos);
            let active: Vec<_> = ids.iter().map(|&i| s.kv.row(group.max(1), i)).collect();
            let mut y = vec![0.; q.len()];
            for h in 0..ATTENTION_HEADS {
                let start = h * ATTENTION_GROUPS / ATTENTION_HEADS * d;
                let a = &q[h * d..][..d];
                let row = &mut y[h * d..][..d];
                let mut pivot = f32::NEG_INFINITY;
                let mut mass = 0.;
                for &(k, v) in &active {
                    let key = &k[start..][..d];
                    let value = &v[start..][..d];
                    let score = a
                        .iter()
                        .zip(key)
                        .map(|(a, b)| f64::from(a * b.to_f32()))
                        .sum::<f64>() as f32
                        * scale(d);
                    let w = if mass == 0. {
                        0.
                    } else {
                        ops::exponential(-(pivot - score).abs()).unwrap()
                    };
                    let (prior, new) = if score > pivot {
                        pivot = score;
                        (w, 1.)
                    } else {
                        (1., w)
                    };
                    mass = mass * prior + new;
                    for (v, b) in row.iter_mut().zip(value) {
                        *v = *v * prior + b.to_f32() * new
                    }
                }
                for (i, v) in row.iter_mut().enumerate() {
                    *v = (*v * (1. / mass)) * sig(gate[h * d + i])
                }
            }

            results.push(y);
        }
        assert!(queries.next().is_none() && index_keys.next().is_none());
        self.mat(Port::attn_output, &results)
    }
    fn mlp(&mut self, src: &[&Packet<'_>], [gate, up, down]: [Port; 3], id: usize) -> Vec<V> {
        let mut g = self.project(gate, src, id);
        let u = self.project(up, src, id);
        for (a, b) in g.iter_mut().zip(u) {
            activate(a, Some(&b))
        }
        self.project(down, &refs(&packets(&g)), id)
    }
    fn feed(&mut self, xs: &[V]) -> Vec<V> {
        let p = packets(xs);
        let inputs = refs(&p);
        let routing = self.project(Port::ffn_gate_inp, &inputs, 0);
        let mut selections = Vec::with_capacity(xs.len());
        let mut gains = Vec::with_capacity(xs.len());
        for mut scores in routing {
            let max = scores.iter().copied().fold(f32::NEG_INFINITY, f32::max);
            for v in &mut scores {
                *v = ops::exponential(*v - max).unwrap()
            }
            let factor = (1. / scores.iter().map(|&v| v as f64).sum::<f64>()) as f32;
            for v in &mut scores {
                *v *= factor
            }
            let ids = selection::ranked(&scores, SLOT);
            let total = (ids.iter().map(|&id| scores[id] as f64).sum::<f64>() as f32)
                .max(f16::MIN_POSITIVE.to_f32());

            gains.push(ids.iter().map(|&id| scores[id] / total).collect::<V>());
            selections.push(ids);
        }
        let routes = demand::Routes::new(&selections, EXPERT);
        let terms = routes.apply(|expert, uses| {
            let active: Vec<_> = uses.iter().map(|&(pos, _)| inputs[pos]).collect();
            self.mlp(
                &active,
                [Port::ffn_gate_exps, Port::ffn_up_exps, Port::ffn_down_exps],
                expert,
            )
        });
        let gate = self.project(Port::ffn_gate_inp_shexp, &inputs, 0);
        let shared = self.mlp(
            &inputs,
            [
                Port::ffn_gate_shexp,
                Port::ffn_up_shexp,
                Port::ffn_down_shexp,
            ],
            0,
        );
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
                        *v += a * gain
                    }
                }
                y
            })
            .collect()
    }
    fn step(&mut self, hidden: &mut [V], s: &mut State, history: &[usize]) {
        let i = self.1.unwrap();
        if STAGES[i].1 {
            self.condition(hidden, history, s)
        }
        let (x, g) = self.mix(
            hidden,
            [
                Port::hc_attn_norm,
                Port::hc_attn_down_inject,
                Port::hc_attn_up,
            ],
        );
        let ys = if STAGES[i].2 {
            self.recurrent(&x, s)
        } else {
            self.attention(&x, s, history.len() - hidden.len())
        };
        assert_eq!(ys.len(), hidden.len());
        for ((h, y), g) in hidden.iter_mut().zip(ys).zip(g) {
            scatter(h, &y, &g)
        }
        let (x, g) = self.mix(
            hidden,
            [Port::hc_ffn_norm, Port::hc_ffn_down_inject, Port::hc_ffn_up],
        );
        let ys = self.feed(&x);
        assert_eq!(ys.len(), hidden.len());
        for ((h, y), g) in hidden.iter_mut().zip(ys).zip(g) {
            scatter(h, &y, &g)
        }
    }
}
fn rotate(x: &mut [f32], width: usize, pos: usize) {
    let r = ATTENTION_ROTARY;
    let ratio = libm::pow(ATTENTION_THETA as f64, -2. / r as f64) as f32;
    let mut theta = pos as f32;
    for j in 0..r / 2 {
        let (s, c) = crate::math::rotation(theta);
        theta *= ratio;
        for block in x.chunks_exact_mut(width) {
            let (a, b) = (block[j], block[j + r / 2]);
            block[j] = a * c - b * s;
            block[j + r / 2] = a * s + b * c;
        }
    }
}
pub struct Sequence {
    states: Vec<State>,
    pub history: Vec<usize>,
}
impl Sequence {
    pub fn new() -> Self {
        Self {
            states: (0..STAGES.len()).map(|_| State::default()).collect(),
            history: Vec::new(),
        }
    }

    // At each layer all projections share the same pending positions.
    // State transitions within the layer remain ordered by causal position.
    fn advance(&mut self, f: &mut Frontier<'_>, first: usize) -> V {
        assert!(first < self.history.len() && self.history.len() <= CONTEXT);
        f.db.position = first;
        let mut hidden = f.table(binding(None, Port::token_embd), &self.history[first..]);
        for h in &mut hidden {
            *h = h.repeat(STREAMS)
        }
        assert_eq!(self.states.len(), STAGES.len());
        for ((i, &(layer, _, _)), state) in STAGES.iter().enumerate().zip(self.states.iter_mut()) {
            assert_eq!(i, layer);
            Layer(f, Some(i)).step(&mut hidden, state, &self.history);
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
        hidden.pop().unwrap()
    }
    pub fn infer(
        &mut self,
        db: &mut Store,
        ids: &[usize],
        limit: usize,
        life: &mut lifecycle::State,
        mut emit: impl FnMut(&[u8]),
    ) -> Option<usize> {
        use lifecycle::Event;
        assert!(!ids.is_empty() && limit > 0);

        let mut first = self.history.len();
        let end = first.checked_add(ids.len()).unwrap();
        assert!(end <= CONTEXT);
        let mut pending = ids;
        loop {
            if !pending.is_empty() {
                let n = pending.len().min(db.batch);
                let (part, rest) = pending.split_at(n);
                self.history.extend_from_slice(part);
                pending = rest;
            }
            life.step(Event::Dispatch).unwrap();
            let mut f = Frontier::new(db);
            let hidden = self.advance(&mut f, first);
            let pos = self.history.len();
            if !pending.is_empty() {
                first = pos;
                life.step(Event::Confirm).unwrap();
                continue;
            }
            let mut readout = Layer(&mut f, None);
            let (mixed, _) = readout.mix(
                &[hidden],
                [
                    Port::output_hc_norm,
                    Port::output_hc_down,
                    Port::output_hc_up,
                ],
            );
            let logits = readout.mat(Port::output, &mixed).pop().unwrap();
            assert_eq!(logits.len(), lex::count());
            let id = (1..logits.len()).fold(0, |a, b| if logits[b] > logits[a] { b } else { a });
            let mut hash = blake3::Hasher::new();
            for chunk in logits.chunks(256) {
                let mut bytes = [0u8; 1024];
                for (a, b) in bytes.chunks_mut(4).zip(chunk) {
                    a.copy_from_slice(&b.to_le_bytes());
                }
                hash.update(&bytes[..chunk.len() * 4]);
            }
            life.step(Event::Confirm).unwrap();
            report!(
                "prediction {} token {} scores {} blake3:{} bytes {:?}",
                pos - 1,
                id,
                logits.len(),
                hash.finalize().to_hex(),
                lex::piece(id)
            );
            if lex::end(id) {
                return None;
            }
            let piece = lex::piece(id);
            assert!(!piece.is_empty(), "unbound control token {}", id);
            emit(piece);
            if pos - end + 1 == limit {
                return Some(id);
            }

            first = pos;
            self.history.push(id);
        }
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

        seq.advance(&mut Frontier::new(db), 0);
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
        Self { history, states }
    }
}
#[cfg(target_os = "none")]
include!("session.rs");
