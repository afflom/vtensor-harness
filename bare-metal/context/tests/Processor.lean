import Std

namespace Processor

/- AAPCS arguments start at x0. The SMCCC function number consumes x0.
   The transfer x[n] ← x[n-1] runs from high to low to preserve each
   argument until its last read. This is independent of the argument type. -/
def shift {α : Type} : Nat → (Nat → α) → Nat → α
  | 0, r => r
  | n+1, r => shift n (fun i => if i = n+1 then r n else r i)

theorem placed {α : Type} (n : Nat) (r : Nat → α) (i : Nat) :
    shift n r i = if 0 < i ∧ i ≤ n then r (i-1) else r i := by
  induction n generalizing r with
  | zero => rw [shift, if_neg (by omega)]
  | succ n ih =>
    rw [shift, ih]
    split
    · rw [if_neg (by omega),if_pos (by omega)]
    · split
      · subst i
        simp
      · rw [if_neg (by omega)]

theorem smccc {α : Type} (n : Nat) (r : Nat → α) (id : α) (i : Nat) (hi : i < n) :
    (if i+1 = 0 then id else shift n r (i+1)) = r i := by
  simp [placed, Nat.succ_le_of_lt hi]

/- A store clears one complete machine word. Its new cursor is the first
   unconsumed byte. A zero-sized linked section performs no writes. -/
def clear (width : Nat) : Nat → Nat → (Nat → Nat) → Nat → Nat
  | 0, _, memory => memory
  | n+1, lo, memory => clear width n (lo+width)
      (fun i => if lo ≤ i ∧ i < lo+width then 0 else memory i)

theorem exactly (width n lo : Nat) (memory : Nat → Nat) (i : Nat) :
    clear width n lo memory i =
      if lo ≤ i ∧ i < lo+n*width then 0 else memory i := by
  induction n generalizing memory lo with
  | zero => rw [clear, if_neg (by simp)]
  | succ n ih =>
    rw [clear, ih, Nat.succ_mul]
    split <;> split <;> first | rfl | omega | split <;> omega

theorem lastStore (lo width n i limit : Nat) (positive : 0 < width)
    (live : i < n) (fits : lo+n*width < limit) :
    lo+i*width < lo+(i+1)*width ∧ lo+(i+1)*width < limit := by
  have next := Nat.mul_le_mul_right width (Nat.succ_le_of_lt live)
  rw [Nat.succ_mul] at next ⊢
  omega

/- CPACR_EL1 read/modify/write preserves every bit outside the field. -/
theorem preserve (prior mask : BitVec 64) :
    (prior ||| mask) &&& ~~~mask = prior &&& ~~~mask := by
  apply BitVec.eq_of_getLsbD_eq
  intro i hi
  simp [hi]
  cases prior[i] <;> cases mask[i] <;> rfl

end Processor
#print axioms Processor.placed
#print axioms Processor.smccc
#print axioms Processor.exactly
#print axioms Processor.lastStore
#print axioms Processor.preserve
