import Std

namespace Publication

-- Each logical extent owns its padding. The order of the visits matters,
-- but the capacity check can be completed before the first visit.
def charge (stride : Nat → Nat) (lengths : List Nat) : Nat :=
  (lengths.map stride).sum

theorem reservation (stride : Nat → Nat) (before after : List Nat) (start limit : Nat)
    (h : start + charge stride (before ++ after) ≤ limit) :
    start + charge stride before ≤ limit ∧
    charge stride after ≤ limit - (start + charge stride before) := by
  simp only [charge, List.map_append, List.sum_append] at *
  omega

theorem repeated (stride : Nat → Nat) (n len : Nat) :
    charge stride (List.replicate n len) = n * stride len := by
  induction n with
  | zero => simp [charge]
  | succ n ih =>
    rw [List.replicate_succ, Nat.succ_mul]
    simp only [charge, List.map_cons, List.sum_cons] at *
    omega

-- Completed children are a sparse stream in visit order. Materializing
-- missing coordinates must leave every earlier coordinate untouched.
def patch {α : Type} : List (Option α) → List α → Option (List α)
  | [], [] => some []
  | some v :: xs, ys => (patch xs ys).map (v :: ·)
  | none :: xs, y :: ys => (patch xs ys).map (y :: ·)
  | _, _ => none

theorem exact {α : Type} (xs : List (Option α)) (ys : List α) :
    (patch xs ys).isSome ↔ xs.countP Option.isNone = ys.length := by
  induction xs generalizing ys with
  | nil => cases ys <;> simp [patch]
  | cons x xs ih =>
    cases x <;> cases ys <;> simp [patch, ih]

theorem idempotent {α : Type} (xs : List α) :
    patch (xs.map some) [] = some xs := by
  induction xs <;> simp_all [patch]

-- Concatenating the logical payloads spans arbitrary fragment boundaries.
-- This concerns the bytes consumed by an incremental digest before padding.
theorem partition {α : Type} (prior : List α) (chunks : List (List α)) :
    chunks.foldl (· ++ ·) prior = prior ++ chunks.flatten := by
  induction chunks generalizing prior with
  | nil => simp
  | cons chunk chunks ih => simp [ih]

#print axioms reservation
#print axioms repeated
#print axioms exact
#print axioms idempotent
#print axioms partition
end Publication
