import Std

namespace Summary

-- A key numbers finite ordered equivalence classes. Equal keys may have
-- different payloads (e.g. signed zeros). Never replace the older one.
def first {α : Type} (key : α → Nat) (x y : α) : α :=
  if key x < key y then y else x

theorem associative {α : Type} (key : α → Nat) (x y z : α) :
    first key (first key x y) z = first key x (first key y z) := by
  unfold first
  repeat' split
  all_goals first | rfl | omega

theorem earliest {α : Type} (key : α → Nat) (x y : α) (h : key x = key y) :
    first key x y = x := by simp [first, h]

theorem compose {α : Type} (key : α → Nat) (xs : List α) (x y : α) :
    first key x (xs.foldl (first key) y) = xs.foldl (first key) (first key x y) := by
  induction xs generalizing y with
  | nil => rfl
  | cons a xs ih =>
    simp only [List.foldl_cons, ih, associative]

-- The wire consumer may retain an arbitrary state. Its update law is
-- sequential byte consumption. No injectivity of the digest is assumed.
theorem delivery {α σ : Type} (put : σ → α → σ) (initial : σ)
    (batches : List (List α)) :
    batches.foldl (fun state batch => batch.foldl put state) initial =
      batches.flatten.foldl put initial := by
  induction batches generalizing initial with
  | nil => rfl
  | cons b bs ih => simp [List.foldl_append, ih]

theorem shiftedCut (x b q : Nat) (hq : 0 < q) :
    b < x / q ↔ (b+1)*q ≤ x := by
  exact Nat.le_div_iff_mul_le hq

end Summary
#print axioms Summary.associative
#print axioms Summary.earliest
#print axioms Summary.compose
#print axioms Summary.delivery
#print axioms Summary.shiftedCut
