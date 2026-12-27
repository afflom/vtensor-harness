//! Single host boundary for a board or firmware integration. The host owns
//! the admitted storage map, I/O, scheduler, BLAKE3 implementation and spans.
#[path = "cells.rs"]
pub mod cells;
#[path = "lifecycle.rs"]
mod lifecycle;
use crate::{Accumulator, Block, Encoding, Expert, Grid, Substitution, LANES, Q8, Q8_WIDTH};
use lifecycle::{Event, State};

pub type Kappa = [u8; 32]; // Prism BLAKE3 digest
pub type Wire = [u8; 3 * size_of::<Kappa>() + 2 * size_of::<u32>()];
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Activation {
    pub model: Kappa,
    pub weights: Kappa,
    pub surface: Kappa,
    pub available: u32,
    pub workers: u32,
}
impl Activation {
    pub fn encode(&self) -> Option<Wire> {
        if self.workers == 0 || self.workers > self.available || self.available > i32::MAX as u32 {
            return None;
        }
        let mut bytes = [0; size_of::<Wire>()];
        let mut tail = &mut bytes[..];
        for field in [
            &self.model[..],
            &self.weights,
            &self.surface,
            &self.available.to_le_bytes(),
            &self.workers.to_le_bytes(),
        ] {
            let (dst, rest) = tail.split_at_mut(field.len());
            dst.copy_from_slice(field);
            tail = rest;
        }
        Some(bytes)
    }
}

#[derive(Clone, Copy)]
pub enum Profile {
    Expert(Grid),
    Grouped(Encoding),
    Symmetric,
}
// Times are measured critical paths in a single board clock domain.
// Each candidate includes all unshared construction, dispatch, transfer,
// arithmetic and retirement work. Shared graph costs cancel on comparison.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kernel {
    Direct,
    Dictionary,
}
#[derive(Clone, Copy)]
pub struct Quote {
    pub kernel: Kernel,
    pub ticks: u64,
    pub peak_bytes: usize,
}
pub fn select(available: usize, quotes: impl IntoIterator<Item = Quote>) -> Option<Kernel> {
    quotes
        .into_iter()
        .filter(|q| q.peak_bytes <= available)
        .min_by_key(|q| (q.ticks, q.peak_bytes))
        .map(|q| q.kernel)
}
pub enum Prepared {
    Dictionary(Substitution),
    Expert(Expert),
    Grouped(Block),
    Symmetric(Q8),
}
pub enum Input<'a> {
    Expert(f32, &'a [i8; LANES]),
    Grouped(f32, &'a [i8; LANES], &'a [i16; crate::rows::PARTS]),
    Symmetric(u16, &'a [i8; Q8_WIDTH]),
}
impl Prepared {
    // Only exact integer coordinates cross projections. Each consumer
    // still contributes its own scale and ordered binary32 addition.
    pub fn apply_resolved(
        &self,
        x: Input<'_>,
        scalar: &mut f32,
        bank: &(impl crate::Consequences + ?Sized),
    ) -> Option<()> {
        let (Self::Dictionary(w), Input::Expert(d, c)) = (self, x) else {
            return None;
        };
        *scalar += w.resolve(d, c, bank);
        scalar.is_finite().then_some(())
    }
    pub fn apply(&self, x: Input<'_>, scalar: &mut f32, grouped: &mut Accumulator) -> Option<()> {
        match (self, x) {
            (Self::Dictionary(w), Input::Expert(d, c)) => *scalar += w.term(d, c),
            (Self::Expert(w), Input::Expert(d, c)) => *scalar += w.term(d, c),
            (Self::Grouped(w), Input::Grouped(d, c, s)) => grouped.apply(w, d, c, s),
            (Self::Symmetric(w), Input::Symmetric(d, c)) => *scalar += w.term(d, c)?,
            _ => return None,
        }
        scalar.is_finite().then_some(())
    }
}

#[derive(Clone, Copy)]
pub struct View {
    pub payload: Kappa,
    pub offset: u64,
    pub profile: Profile,
}
// Live operands are views of an already activated graph. Keep them distinct
// from immutable checkpoint blocks. A board schedules independent rows or
// heads and settles each operation against the same provider identity.
use crate::ops;
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Work {
    Rms {
        width: usize,
    },
    Hyper {
        width: usize,
        elements: usize,
        gated: bool,
    },
    Delta {
        width: usize,
        gates: usize,
        project: bool,
    },
}
pub enum Operation<'a> {
    Rms {
        input: &'a [f32],
        epsilon: f32,
        output: &'a mut [f32],
    },
    Hyper {
        input: &'a [f32],
        weights: &'a [f32],
        gated: bool,
        scale: f32,
        output: &'a mut [f32],
    },
    Delta {
        step: ops::Delta<'a>,
        state: &'a mut [f32],
        scratch: &'a mut [f32],
        projection: Option<(&'a [f32], &'a mut [f32])>,
    },
}
impl Operation<'_> {
    fn work(&self) -> Work {
        match self {
            Self::Rms { input, .. } => Work::Rms { width: input.len() },
            Self::Hyper {
                input,
                output,
                gated,
                ..
            } => Work::Hyper {
                width: output.len(),
                elements: input.len(),
                gated: *gated,
            },
            Self::Delta {
                step, projection, ..
            } => Work::Delta {
                width: step.key.len(),
                gates: step.log_decay.len(),
                project: projection.is_some(),
            },
        }
    }
    pub fn run(self) -> Option<()> {
        match self {
            Self::Rms {
                input,
                epsilon,
                output,
            } => {
                if input.len() != output.len() {
                    return None;
                }
                ops::rms(
                    input.len(),
                    epsilon,
                    |i| Some(input[i]),
                    |i, v| {
                        output[i] = v;
                        Some(())
                    },
                )
            }
            Self::Hyper {
                input,
                weights,
                gated,
                scale,
                output,
            } => {
                let n = output.len();
                let count = input.len().checked_div(n)?;
                if count * n != input.len()
                    || weights.len() != if gated { input.len() } else { count }
                {
                    return None;
                }
                for (i, v) in output.iter_mut().enumerate() {
                    *v = ops::hyper(count, gated, scale, |h| {
                        let lane = h * n + i;
                        Some((input[lane], weights[if gated { lane } else { h }]))
                    })?;
                }
                Some(())
            }
            Self::Delta {
                step,
                state,
                scratch,
                projection,
            } => ops::delta(step, state, scratch, projection),
        }
    }
}
// The local coordinate is reversible within the admitted dictionary.
// Expand it at a provider boundary rather than hashing inside each lane.
pub fn contribution_address<H: Host>(dictionary: Kappa, view: crate::Contribution) -> Kappa {
    let mut bytes = [0; size_of::<Kappa>() + size_of::<u64>()];
    bytes[..size_of::<Kappa>()].copy_from_slice(&dictionary);
    bytes[size_of::<Kappa>()..].copy_from_slice(&view.coordinate().to_le_bytes());
    H::kappa(&bytes)
}

pub trait Host {
    fn settle_operation(&mut self, provider: Kappa, work: Work, ok: bool);
    fn capabilities(&self) -> Activation;
    fn kappa(bytes: &[u8]) -> Kappa;
    // Resolve the exact admitted block in the named checkpoint. The address
    // map must also authorize the requested profile and offset.
    fn resolve(&mut self, root: Kappa, view: View) -> Option<&[u8]>;
    // Generation changes on replacement or loss of backing integrity.
    // The host owns the placement map and admits retention from live capacity.
    fn generation(&self) -> Kappa;
    // Existing verified projections are consumed before planning new work.
    // Omit infeasible plans. Unknown timing is never inferred from bytes.
    fn expert_quotes(&self, view: View) -> Option<(usize, &[Quote])>;
    fn take_projection(&mut self, view: View) -> Option<Projection>;
    fn retain_projection(&mut self, projection: Projection);
    // Dispatch every selected input, preserving row order for each output.
    fn dispatch(&mut self, view: View, block: &Prepared, workers: u32) -> Option<()>;
    fn settle(&mut self, provider: Kappa, view: View, confirmed_bytes: usize, ok: bool);
}
// Immutable, board-owned storage. Only the activated provider can issue a
// projection. Reuse incurs no additional transport or verification charge.
pub struct Projection {
    provider: Kappa,
    generation: Kappa,
    view: View,
    block: Prepared,
}
impl Projection {
    pub fn matches(&self, view: View) -> bool {
        use Profile::*;
        self.view.payload == view.payload
            && self.view.offset == view.offset
            && match (self.view.profile, view.profile) {
                (Expert(a), Expert(b)) => {
                    core::mem::discriminant(&a) == core::mem::discriminant(&b)
                }
                (Grouped(a), Grouped(b)) => {
                    core::mem::discriminant(&a) == core::mem::discriminant(&b)
                }
                (Symmetric, Symmetric) => true,
                _ => false,
            }
    }
}
pub struct Provider<H: Host> {
    host: H,
    activation: Activation,
    id: Kappa,
    state: State,
}
impl<H: Host> Provider<H> {
    pub fn activate(host: H, admitted: Kappa) -> Option<Self> {
        let activation = host.capabilities();
        let id = H::kappa(&activation.encode()?);
        let mut state = State::default();
        state.step(Event::Bind)?;
        (id == admitted).then_some(Self {
            state,
            host,
            activation,
            id,
        })
    }
    fn start(&mut self) -> Option<()> {
        self.state.step(Event::Open)?;
        self.state.step(Event::Dispatch)
    }
    fn release(&mut self, result: Option<()>) -> Option<()> {
        if result.is_some() {
            self.state.step(Event::Confirm)?;
            self.state.step(Event::Finish)?;
        } else {
            self.state.step(Event::Reject)?;
        }
        self.state.step(Event::Idle)?;
        result
    }
    fn resolve(&mut self, view: View, bytes: &mut usize) -> Option<Projection> {
        if self.host.capabilities() != self.activation {
            return None;
        }
        let generation = self.host.generation();
        if let Some(p) = self.host.take_projection(view) {
            if p.provider != self.id || !p.matches(view) {
                return None;
            }
            if p.generation == generation {
                return Some(p);
            }
        }
        let kernel = if matches!(view.profile, Profile::Expert(_)) {
            let (capacity, quotes) = self.host.expert_quotes(view)?;
            Some(select(capacity, quotes.iter().copied())?)
        } else {
            None
        };
        let data = self.host.resolve(self.activation.weights, view)?;
        if H::kappa(data) != view.payload {
            return None;
        }
        *bytes = data.len();
        let block = match view.profile {
            Profile::Expert(f) => match kernel? {
                Kernel::Direct => Prepared::Expert(Expert::prepare(f, data)?),
                Kernel::Dictionary => Prepared::Dictionary(Substitution::prepare(f, data)?),
            },
            Profile::Grouped(f) => Prepared::Grouped(Block::prepare(f, data)?),
            Profile::Symmetric => Prepared::Symmetric(Q8::prepare(data)?),
        };
        Some(Projection {
            provider: self.id,
            generation,
            view,
            block,
        })
    }
    pub fn project(&mut self, view: View) -> Option<Projection> {
        self.start()?;
        let mut bytes = 0;
        let projection = self.resolve(view, &mut bytes);
        self.host.settle(self.id, view, bytes, projection.is_some());
        self.release(projection.as_ref().map(|_| ()))?;
        projection
    }
    pub fn apply(&mut self, p: &Projection) -> Option<()> {
        self.start()?;
        let result = (self.activation == self.host.capabilities()
            && self.id == p.provider
            && self.host.generation() == p.generation)
            .then(|| {
                self.host
                    .dispatch(p.view, &p.block, self.activation.workers)
            })
            .flatten();
        self.host.settle(self.id, p.view, 0, result.is_some());
        self.release(result)
    }
    pub fn retain(&mut self, p: Projection) -> Option<()> {
        if self.id != p.provider
            || self.activation != self.host.capabilities()
            || self.host.generation() != p.generation
        {
            return None;
        }
        self.host.retain_projection(p);
        Some(())
    }
    pub fn execute(&mut self, view: View) -> Option<()> {
        self.start()?;
        let mut bytes = 0;
        let result = self.resolve(view, &mut bytes).and_then(|p| {
            if self.host.generation() != p.generation {
                return None;
            }
            self.host
                .dispatch(p.view, &p.block, self.activation.workers)?;
            self.retain(p)
        });
        self.host.settle(self.id, view, bytes, result.is_some());
        self.release(result)
    }
    pub fn compute(&mut self, operation: Operation<'_>) -> Option<()> {
        self.start()?;
        let work = operation.work();
        let result = (self.activation == self.host.capabilities())
            .then(|| operation.run())
            .flatten();
        self.host.settle_operation(self.id, work, result.is_some());
        self.release(result)
    }
    pub fn into_host(self) -> H {
        self.host
    }
}
