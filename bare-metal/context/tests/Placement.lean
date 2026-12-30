import Std

namespace Placement

/- The placement domain begins at the linked stack top. The boot bank
   ends at e and the first secondary stack grows down from base + stride.
   Prove the properties for any positive alignment and CPU count. -/

def align (e a : Nat) := (e + a - 1) / a * a

theorem upper (e a : Nat) (ha : 0 < a) : e ≤ align e a := by
  have h := Nat.mod_lt (e + a - 1) ha
  have eq := Nat.mod_add_div (e + a - 1) a
  unfold align
  rw [Nat.mul_comm]
  omega

theorem least (e a q : Nat) (ha : 0 < a) (fits : e ≤ q * a) :
    align e a ≤ q * a := by
  apply Nat.mul_le_mul_right
  apply Nat.lt_succ_iff.mp
  rw [Nat.div_lt_iff_lt_mul ha, Nat.succ_mul]
  omega

def boundary (e a d count : Nat) := align e a + count * align d a

theorem interval (e a d i : Nat) (ha : 0 < a) :
    boundary e a d i + d ≤ boundary e a d (i+1) := by
  unfold boundary
  rw [Nat.succ_mul]
  have h := upper d a ha
  omega

theorem disjoint (e a d i j : Nat) (h : i < j) :
    boundary e a d (i+1) ≤ boundary e a d j :=
  Nat.add_le_add_left (Nat.mul_le_mul_right (align d a) h) _

/- Among layouts with aligned starts and strides that admit every
   declared stack, none leaves a larger suffix for other allocations. -/
theorem minimal (e a d count start stride : Nat) (ha : 0 < a)
    (first : e ≤ start * a) (size : d ≤ stride * a) :
    boundary e a d count ≤ start * a + count * (stride * a) :=
  Nat.add_le_add (least e a start ha first)
    (Nat.mul_le_mul_left count (least d a stride ha size))

theorem refusal (e a d count start stride limit : Nat) (ha : 0 < a)
    (first : e ≤ start * a) (size : d ≤ stride * a)
    (full : limit ≤ boundary e a d count) :
    limit ≤ start * a + count * (stride * a) :=
  Nat.le_trans full (minimal e a d count start stride ha first size)

end Placement
#print axioms Placement.interval
#print axioms Placement.disjoint
#print axioms Placement.minimal
#print axioms Placement.refusal
