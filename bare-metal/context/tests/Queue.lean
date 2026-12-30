import Std

namespace Transport

/- The device sees the low bits of the cursor. The corresponding cyclic
   distance recovers every live advance smaller than the counter domain. -/
def distance (n start finish : Nat) := (finish + n - start) % n

theorem recover (n start amount : Nat) (a : start < n) (b : amount < n) :
    distance n start ((start + amount) % n) = amount := by
  unfold distance
  by_cases wraps : start + amount ≥ n
  · rw [Nat.mod_eq_sub_mod wraps, Nat.mod_eq_of_lt (show start + amount - n < n by omega)]
    rw [show start + amount - n + n - start = amount by omega, Nat.mod_eq_of_lt b]
  · rw [Nat.mod_eq_of_lt (show start + amount < n by omega)]
    rw [show start + amount + n - start = amount + n by omega, Nat.add_mod_right, Nat.mod_eq_of_lt b]

/- The split ring is a quotient of the cursor domain. Positions in the
   same outstanding batch are distinct even across a producer wrap. -/
theorem disjoint {slots modulus i j : Nat} (start : Nat)
    (divides : slots ∣ modulus) (left : i < slots) (right : j < slots)
    (same : (start + i) % modulus % slots = (start + j) % modulus % slots) : i = j := by
  rw [Nat.mod_mod_of_dvd _ divides, Nat.mod_mod_of_dvd _ divides,
    ← Nat.mod_add_mod start slots i, ← Nat.mod_add_mod start slots j] at same
  have bound : start % slots < slots := Nat.mod_lt start (by omega)
  have h := congrArg (distance slots (start % slots)) same
  rwa [recover _ _ _ bound left, recover _ _ _ bound right] at h

theorem available {n start submitted seen : Nat} (a : start < n)
    (b : submitted < n) (c : seen < n) :
    distance n start ((start + seen) % n) ≤ distance n start ((start + submitted) % n)
      ↔ seen ≤ submitted := by
  rw [recover _ _ _ a b, recover _ _ _ a c]

/- Descriptor heads invert to whole request ordinals. No head of an
   admitted request can extend the chain beyond its ring. -/
theorem descriptor {n width i : Nat} (positive : 0 < width) (inside : i < n / width) :
    (i * width) / width = i ∧ (i * width) % width = 0 ∧ i * width + width ≤ n := by
  have le := Nat.mul_le_mul_right width (show i + 1 ≤ n / width by omega)
  rw [Nat.add_mul, Nat.one_mul] at le
  refine ⟨Nat.mul_div_cancel i positive, Nat.mul_mod_left _ _, Nat.le_trans le ?_⟩
  exact Nat.div_mul_le_self n width

/- A positive expected write length is a linear completion witness.
   The cleared ordinal no longer admits even a successful duplicate. -/
def retire (pending : Nat → Nat) (head length status : Nat) : Option (Nat → Nat) :=
  if pending head ≠ 0 ∧ length = pending head ∧ status = 0 then
    some (fun k => if k = head then 0 else pending k)
  else none

theorem once {pending next : Nat → Nat} {head length status : Nat}
    (accepted : retire pending head length status = some next) :
    (∀ len code, retire next head len code = none) ∧
    (∀ k, k ≠ head → next k = pending k) := by
  unfold retire at accepted
  split at accepted
  · cases accepted
    simp [retire]
    intro k h
    simp [h]
  · contradiction

end Transport
#print axioms Transport.recover
#print axioms Transport.disjoint
#print axioms Transport.available
#print axioms Transport.descriptor
#print axioms Transport.once
