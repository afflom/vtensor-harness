// ABI shared by the scalar reference and physical providers.
use super::{Group, FACTOR_MASK, LANES, SUMS};
include!("../.local/system/algebra.rs");
include!("../.local/system/support.rs");
const _: () = verify_binding();
