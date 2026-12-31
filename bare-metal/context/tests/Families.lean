import Std

namespace Families

-- A proof of each instance lifts to ordered use, including aliases.
-- The environment is an argument of the rule, never inferred from a body hash.
theorem simulate {A B I : Type} (rel : A → B → Prop)
    (ideal : A → I → A) (actual : B → I → B) (legal : I → Prop)
    (step : ∀ a b i, legal i → rel a b → rel (ideal a i) (actual b i))
    (xs : List I) (ok : ∀ i ∈ xs, legal i) (a : A) (b : B) (init : rel a b) :
    rel (xs.foldl ideal a) (xs.foldl actual b) := by
  induction xs generalizing a b with
  | nil => exact init
  | cons x xs ih =>
    simp only [List.foldl_cons]
    exact ih (fun i hi => ok i (List.mem_cons_of_mem _ hi)) _ _
      (step a b x (ok x (by simp)) init)

-- A local no-effect step advances the PC. It is NOT a zero-cost step.
theorem stutter {State : Type} (steps : List Nat) (pc : Nat) (state : State) :
    steps.foldl (fun p n => (p.1 + n, p.2)) (pc, state) = (pc + steps.sum, state) := by
  induction steps generalizing pc with
  | nil => simp
  | cons n ns ih => simp [ih, Nat.add_assoc]

-- Exact integer prefixes for arbitrary input cardinality and sign.
theorem triangle (xs : List Int) :
    xs.sum.natAbs ≤ (xs.map Int.natAbs).sum := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    simp only [List.sum_cons, List.map_cons]
    exact Nat.le_trans (Int.natAbs_add_le _ _) (Nat.add_le_add_left ih _)

theorem signedPrefix (budget bits : Nat) (fits : budget < 2 ^ (bits - 1))
    (xs ys : List Int) (bound : ((xs ++ ys).map Int.natAbs).sum ≤ budget) :
    xs.sum.natAbs < 2 ^ (bits - 1) := by
  rw [List.map_append, List.sum_append] at bound
  exact Nat.lt_of_le_of_lt (Nat.le_trans (triangle xs)
    (Nat.le_trans (Nat.le_add_right _ _) bound)) fits

#print axioms simulate
#print axioms stutter
#print axioms signedPrefix
end Families

