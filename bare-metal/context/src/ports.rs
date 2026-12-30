include!("../.local/system/ports.rs");

// An observation can require only some results of a multi-output kernel.
// The linker materializes each call's rights as a constant, indexed like
// the binding table. No allocation or traversal on the inference path.
pub struct Region<const N: usize>([bool; N]);
impl<const N: usize> Region<N> {
    pub const fn new(ports: &[Port]) -> Self {
        let mut allowed = [false; N];
        let mut i = 0;
        while i < ports.len() {
            allowed[ports[i] as usize] = true;
            i += 1;
        }
        Self(allowed)
    }
    #[inline]
    pub fn resolve(&self, slots: &[usize; N], role: Port) -> usize {
        let i = role as usize;
        assert!(self.0[i], "operand outside working set");
        slots[i].checked_sub(1).expect("unbound operand")
    }
}
