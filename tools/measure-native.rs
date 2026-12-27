//! Use the same runtime feature admission and contraction as the live trial.
use disclosed as product;
#[path = "measure-consequences.rs"]
mod trial;
#[cfg(target_arch = "x86_64")]
#[path = "leaf-x86.rs"]
mod x86;
fn main() {
    trial::main()
}
