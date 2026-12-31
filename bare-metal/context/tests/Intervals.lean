import Std

namespace Intervals

def inside (a b x : Nat) := a ≤ x ∧ x < b

/- Pointwise set equality suffices even when either residual is empty. -/
theorem difference {a b s t : Nat} (left : a ≤ s) (fits : s ≤ t)
    (right : t ≤ b) (x : Nat) :
    (inside a b x ∧ ¬ inside s t x) ↔ (inside a s x ∨ inside t b x) := by
  unfold inside
  omega

theorem conservation {a b s t : Nat} (left : a ≤ s) (fits : s ≤ t)
    (right : t ≤ b) : (s - a) + (t - s) + (b - t) = b - a := by omega

theorem join {a b s t : Nat} (left : a ≤ s) (fits : s ≤ t)
    (right : t ≤ b) (x : Nat) :
    inside a b x ↔ (inside a s x ∨ inside s t x ∨ inside t b x) := by
  unfold inside
  omega

/- If the lowest admissible address fails, a later address in the same
   interval cannot help. The addition-free machine check cannot wrap. -/
theorem witness {a first size b : Nat} (lower : a ≤ first)
    (allowed : Nat → Prop) (valid : allowed first)
    (least : ∀ s, a ≤ s → allowed s → first ≤ s) :
    (first ≤ b ∧ size ≤ b - first) ↔
    (∃ s, a ≤ s ∧ allowed s ∧ s + size ≤ b) := by
  constructor
  · intro h
    exact ⟨first, lower, valid, by omega⟩
  · rintro ⟨s, bound, ok, space⟩
    have h := least s bound ok
    omega

def ceiling (a q : Nat) := (a + q - 1) / q * q

theorem minimal (a q : Nat) (pos : 0 < q) :
    a ≤ ceiling a q ∧ ∀ n, a ≤ n * q → ceiling a q ≤ n * q := by
  unfold ceiling
  constructor
  · have h := Nat.mod_lt (a + q - 1) pos
    have e := Nat.mod_add_div (a + q - 1) q
    rw [Nat.mul_comm]
    omega
  · intro n bound
    apply Nat.mul_le_mul_right
    apply Nat.lt_succ_iff.mp
    rw [Nat.div_lt_iff_lt_mul pos, Nat.succ_mul]
    omega

/- Each nonempty fragment holds the record in its own bytes. -/
theorem room {i j q : Nat} (more : i*q < j*q) :
    q ≤ j*q - i*q := by
  have h : i < j := by
    apply Nat.lt_of_not_ge
    intro hn
    have hh := Nat.mul_le_mul_right q hn
    omega
  have k := Nat.mul_le_mul_right q (show i+1 ≤ j by omega)
  rw [Nat.succ_mul] at k
  omega

/- Publication operates on page boundaries. New slots cannot overlap any
   pre-existing live address even if the prior mark exceeded the last one. -/
theorem reclaimed {limit old live : Nat} (held : live ≤ old) (slot : Nat) :
    (limit - old ≤ slot ∧ slot < limit - live) ↔
      (slot < limit ∧ live ≤ limit - 1 - slot ∧ limit - 1 - slot < old) := by
  omega

theorem pinned {limit first slot count : Nat} (present : slot < limit - first)
    (enough : count ≤ slot + 1) :
    first ≤ limit - 1 - slot ∧ limit - 1 - slot + count ≤ limit := by omega

end Intervals
#print axioms Intervals.difference
#print axioms Intervals.conservation
#print axioms Intervals.join
#print axioms Intervals.witness
#print axioms Intervals.minimal
#print axioms Intervals.room
#print axioms Intervals.reclaimed
#print axioms Intervals.pinned
