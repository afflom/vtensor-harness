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

-- Project an ordered machine trace onto an observation. A disjoint write
-- may disappear from that observation while its action remains in the trace.
theorem observations {Site Value Event : Type} (write : Event → Site → Prop)
    (step : (Site → Value) → Event → (Site → Value))
    (locality : ∀ s e i, ¬ write e i → step s e i = s i)
    (watch : Site → Prop) (events : List Event)
    (apart : ∀ e ∈ events, ∀ i, watch i → ¬ write e i)
    (initial : Site → Value) (prior : List Event) :
    let result := events.foldl (fun p e => (step p.1 e, p.2 ++ [e])) (initial, prior)
    result.2 = prior ++ events ∧ ∀ i, watch i → result.1 i = initial i := by
  induction events generalizing initial prior with
  | nil => simp
  | cons e es ih =>
    have tail := ih (fun x h => apart x (List.mem_cons_of_mem _ h))
      (step initial e) (prior ++ [e])
    simp only [List.foldl_cons]
    refine ⟨?_, ?_⟩
    · simpa only [List.append_assoc, List.singleton_append] using tail.1
    · exact fun i hi => (tail.2 i hi).trans (locality initial e i (apart e (by simp) i hi))

-- A protected observation can cross a proof context only after all
-- source assumptions missing in the destination have been established.
theorem discharge {A : Type} (valid : A → Prop) (source target : A → Prop) [DecidablePred target]
    (result : Prop) (localProof : (∀ a, source a → valid a) → result)
    (supply : ∀ a, source a → ¬ target a → valid a)
    (context : ∀ a, target a → valid a) : result := by
  apply localProof
  intro a h
  by_cases t : target a
  · exact context a t
  · exact supply a h t

#print axioms discharge
#print axioms observations
#print axioms simulate
#print axioms stutter
#print axioms signedPrefix
end Families

