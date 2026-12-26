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
pub trait Host {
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
    pub fn into_host(self) -> H {
        self.host
    }
}
