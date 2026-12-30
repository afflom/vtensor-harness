import Std

namespace Claims

/- The packed coordinates belong to the discovery order, independent of
   gaps in the controller's line domain. -/
theorem distinct {i j bits : Nat} (different : i ≠ j) :
    (i / bits, i % bits) ≠ (j / bits, j % bits) := by
  intro pair
  have ⟨word, bit⟩ := Prod.mk.inj pair
  apply different
  calc
    i = i % bits + bits * (i / bits) := (Nat.mod_add_div i bits).symm
    _ = j % bits + bits * (j / bits) := by rw [word, bit]
    _ = j := Nat.mod_add_div j bits

/- An ordinal fits exactly when its word is reserved. Consequently a
   smaller word count than the final ordinal needs cannot cover the set. -/
theorem covered {bits : Nat} (positive : 0 < bits) (count words : Nat) :
    (∀ i, i < count → i / bits < words) ↔ count ≤ words * bits := by
  constructor
  · intro covers
    apply Nat.le_of_not_gt
    intro h
    have bad := (Nat.div_lt_iff_lt_mul positive).mp (covers (words * bits) h)
    exact (Nat.lt_irrefl _ bad)
  · intro fits i bound
    exact (Nat.div_lt_iff_lt_mul positive).mpr (Nat.lt_of_lt_of_le bound fits)

theorem minimal (bits : Nat) (last : Nat) :
    let words := last / bits + 1
    (∀ i, i < last + 1 → i / bits < words) ∧
    (∀ n, (∀ i, i < last + 1 → i / bits < n) → words ≤ n) := by
  constructor
  · intro i bound
    exact Nat.lt_succ_of_le (Nat.div_le_div_right (Nat.le_of_lt_succ bound))
  · intro n fits
    exact fits last (Nat.lt_succ_self _)

/- Model the linearization point of the atomic OR. Reading any ordinal
   after acquisition adds exactly the granted ordinal to the old set. -/
def active {bits : Nat} (table : Nat → BitVec bits) (i : Nat) :=
  (table (i / bits)).getLsbD (i % bits)

def acquire {bits : Nat} (table : Nat → BitVec bits) (i word : Nat) :=
  if word = i / bits then table word ||| ((1 : BitVec bits) <<< (i % bits))
  else table word

theorem exclusive {bits : Nat} (positive : 0 < bits) (table : Nat → BitVec bits)
    (i j : Nat) : active (acquire table i) j = (active table j || decide (j = i)) := by
  unfold active acquire
  by_cases equal : j = i
  · subst j
    simp [Nat.mod_lt i positive]
  · by_cases word : j / bits = i / bits
    · have different : j % bits ≠ i % bits := by
        intro h
        exact distinct (bits := bits) equal (Prod.ext word h)
      simp only [word, ↓reduceIte, BitVec.getLsbD_or, BitVec.getLsbD_shiftLeft,
        decide_eq_false equal, Bool.or_false]
      rcases Nat.lt_or_gt_of_ne different with h | h
      · simp [h]
      · have nz : j % bits - i % bits ≠ 0 := by omega
        simp [nz]
    · simp [word, equal]

/- Observations after a finite sequence of successfully retired lines.
   Failure to retire a line cannot extend the trace. -/
def first (wanted : Nat) : List Nat → Option (List Nat)
  | [] => none
  | id :: rest => if id = wanted then some rest else first wanted rest

theorem foreign {wanted : Nat} (before after : List Nat) (other : wanted ∉ before) :
    first wanted (before ++ after) = first wanted after := by
  induction before with
  | nil => rfl
  | cons id tail ih =>
    simp only [List.mem_cons, not_or] at other
    simp [first, Ne.symm other.1, ih other.2]

theorem settlesOnlyOnce {wanted : Nat} (before after : List Nat) (other : wanted ∉ before) :
    first wanted (before ++ wanted :: after) = some after := by
  rw [foreign before _ other]
  simp [first]

theorem stillPending {wanted : Nat} (before : List Nat) (other : wanted ∉ before) :
    first wanted before = none := by
  simpa [first] using foreign before [] other

end Claims
#print axioms Claims.distinct
#print axioms Claims.covered
#print axioms Claims.minimal
#print axioms Claims.exclusive
#print axioms Claims.foreign
#print axioms Claims.settlesOnlyOnce
#print axioms Claims.stillPending
