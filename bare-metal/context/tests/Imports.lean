import Std

namespace Imports

-- Group the imported entries by their unique consumer and discard the
-- synthetic bridge id. Local entries remain in encounter order.
variable {R L : Type}

def cut (pos : Nat) : List (Sum R L) → List (Nat × R) × List L
  | [] => ([], [])
  | .inl a :: xs =>
      let p := cut (pos + 1) xs
      ((pos, a) :: p.1, p.2)
  | .inr b :: xs =>
      let p := cut (pos + 1) xs
      (p.1, b :: p.2)

def takeHere (pos : Nat) : List (Nat × R) → Option (R × List (Nat × R))
  | [] => none
  | (i, a) :: rest => if i = pos then some (a, rest) else none

theorem later (pos i : Nat) (before : pos < i) (xs : List (Sum R L)) :
    takeHere pos (cut i xs).1 = none := by
  induction xs generalizing i with
  | nil => rfl
  | cons x xs ih =>
    cases x with
    | inl a => simp [cut, takeHere, Nat.ne_of_gt before]
    | inr b => exact ih (i+1) (by omega)

def restore (pos : Nat) : Nat → List (Nat × R) → List L → List (Sum R L)
  | 0, _, _ => []
  | n+1, rs, ls =>
    match takeHere pos rs with
    | some (a, tail) => .inl a :: restore (pos+1) n tail ls
    | none =>
      match ls with
      | [] => []
      | b :: tail => .inr b :: restore (pos+1) n rs tail

theorem count (pos : Nat) (xs : List (Sum R L)) :
    (cut pos xs).1.length + (cut pos xs).2.length = xs.length := by
  induction xs generalizing pos with
  | nil => rfl
  | cons x xs ih =>
    specialize ih (pos+1)
    cases x <;> simp [cut] <;> omega

theorem recover (pos : Nat) (xs : List (Sum R L)) :
    restore pos xs.length (cut pos xs).1 (cut pos xs).2 = xs := by
  induction xs generalizing pos with
  | nil => rfl
  | cons x xs ih =>
    cases x with
    | inl a => simp [cut, restore, takeHere, ih]
    | inr b => simp [cut, restore, later pos (pos+1) (Nat.lt_succ_self pos), ih]

theorem unique (pos : Nat) (xs ys : List (Sum R L)) (same : cut pos xs = cut pos ys) :
    xs = ys := by
  have equal := count pos xs
  rw [same, count] at equal
  calc
    xs = restore pos xs.length (cut pos xs).1 (cut pos xs).2 := (recover pos xs).symm
    _ = ys := by rw [same, ← equal, recover]

#print axioms unique
end Imports
