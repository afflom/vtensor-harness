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

/- A nonempty private slot grant must fit between the occupied heap
   and the shared boundary. Zero slots are feasible even when the two
   aligned endpoints cross. -/
theorem grant (start limit page n : Nat) (hp : 0 < page) :
    n ≤ limit / page - (start + page - 1) / page ↔
      n = 0 ∨ ∃ i : Nat, start ≤ i * page ∧ (i + n) * page ≤ limit := by
  constructor
  · intro h
    by_cases hz : n = 0
    · exact Or.inl hz
    · refine Or.inr ⟨(start + page - 1) / page, upper start page hp, ?_⟩
      rw [← Nat.le_div_iff_mul_le hp]
      omega
  · rintro (rfl | ⟨i, h, fits⟩)
    · exact Nat.zero_le _
    · have l := least start page i hp h
      unfold align at l
      have q := Nat.le_of_mul_le_mul_right l hp
      rw [← Nat.le_div_iff_mul_le hp] at fits
      omega

/- Occupied heap bytes include bookkeeping. The sealed mapping has a
   separate address domain and is charged exactly once. -/
theorem settlement (origin heap limit live used residents slots page shared : Nat)
    (base : origin ≤ heap) (payload : live ≤ used) (valid : residents ≤ slots)
    (fit : heap + used + slots * page ≤ limit) :
    (heap - origin) + live + (used - live) + residents * page +
      (slots - residents) * page + (limit - heap - used - slots * page) + shared =
      limit - origin + shared := by
  have h := Nat.mul_le_mul_right page valid
  rw [Nat.sub_mul]
  omega

end Placement
#print axioms Placement.interval
#print axioms Placement.disjoint
#print axioms Placement.minimal
#print axioms Placement.refusal
#print axioms Placement.grant
#print axioms Placement.settlement
