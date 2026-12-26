//! Single host boundary for a board or firmware integration. The host owns
//! the admitted storage map, I/O, scheduler, BLAKE3 implementation and spans.
use crate::{Accumulator, Block, Encoding, Expert, Grid, LANES, Q8, Q8_WIDTH};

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
pub enum Prepared {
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
    pub fn apply(&self, x: Input<'_>, scalar: &mut f32, grouped: &mut Accumulator) -> Option<()> {
        match (self, x) {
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
pub trait Host {
    fn settle_operation(&mut self, provider: Kappa, work: Work, ok: bool);
    fn capabilities(&self) -> Activation;
    fn kappa(bytes: &[u8]) -> Kappa;
    // Resolve the exact admitted block in the named checkpoint. The address
    // map must also authorize the requested profile and offset.
    fn resolve(&mut self, root: Kappa, view: View) -> Option<&[u8]>;
    // Dispatch every selected input, preserving row order for each output.
    fn dispatch(&mut self, view: View, block: &Prepared, workers: u32) -> Option<()>;
    fn settle(&mut self, provider: Kappa, view: View, confirmed_bytes: usize, ok: bool);
}
pub struct Provider<H: Host> {
    host: H,
    activation: Activation,
    id: Kappa,
}
impl<H: Host> Provider<H> {
    pub fn activate(host: H, admitted: Kappa) -> Option<Self> {
        let activation = host.capabilities();
        let id = H::kappa(&activation.encode()?);
        (id == admitted).then_some(Self {
            host,
            activation,
            id,
        })
    }
    pub fn execute(&mut self, view: View) -> Option<()> {
        let mut confirmed = 0;
        let result = (|| {
            if self.host.capabilities() != self.activation {
                return None;
            }
            let block = {
                let data = self.host.resolve(self.activation.weights, view)?;
                if H::kappa(data) != view.payload {
                    return None;
                }
                confirmed = data.len();
                match view.profile {
                    Profile::Expert(f) => Prepared::Expert(Expert::prepare(f, data)?),
                    Profile::Grouped(f) => Prepared::Grouped(Block::prepare(f, data)?),
                    Profile::Symmetric => Prepared::Symmetric(Q8::prepare(data)?),
                }
            };
            self.host.dispatch(view, &block, self.activation.workers)
        })();
        self.host.settle(self.id, view, confirmed, result.is_some());
        result
    }
    pub fn compute(&mut self, operation: Operation<'_>) -> Option<()> {
        let work = operation.work();
        let result = (self.activation == self.host.capabilities())
            .then(|| operation.run())
            .flatten();
        self.host.settle_operation(self.id, work, result.is_some());
        result
    }
    pub fn into_host(self) -> H {
        self.host
    }
}
