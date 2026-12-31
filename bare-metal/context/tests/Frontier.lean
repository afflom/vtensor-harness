import Std

namespace CausalRegions

variable {Item State : Type}

/- The carry can be any complete ordered state. No associativity of the
   update, commutativity or independence of successive positions is used. -/
theorem carry (step : State → Item → State) (s : State)
    (pending : List Item) (capacity : Nat) :
    let n := min pending.length capacity
    (pending.drop n).foldl step ((pending.take n).foldl step s) =
      pending.foldl step s := by
  dsimp only
  rw [← List.foldl_append, List.take_append_drop]

theorem consumed (prior pending : List Item) (capacity : Nat) :
    let n := min pending.length capacity
    let history := prior ++ pending.take n
    history.drop prior.length = pending.take n ∧
    history ++ pending.drop n = prior ++ pending ∧
    history.length - prior.length = n := by
  dsimp only
  simp [List.append_assoc, List.take_append_drop, Nat.min_comm]

theorem canObserve (pending : List Item) (capacity : Nat) :
    (pending.drop (min pending.length capacity)).isEmpty = true ↔
      pending.length ≤ capacity := by
  rw [List.isEmpty_iff_length_eq_zero, List.length_drop]
  omega

/- A continuation that has not yet consumed its suffix must make progress.
   A zero capacity needs separate rejection or suspension by the provider. -/
theorem progress (pending : List Item) (capacity budget : Nat)
    (ready : 0 < capacity) (demand : pending ≠ []) :
    (pending.drop (min pending.length capacity)).length + budget <
      pending.length + budget := by
  have h : 0 < pending.length := List.length_pos_iff.mpr demand
  rw [List.length_drop]
  omega

theorem feedback (pos last limit : Nat)
    (atEnd : last ≤ pos) (authorized : pos - last + 1 ≤ limit)
    (again : pos - last + 1 ≠ limit) :
    (pos + 1) - last + 1 ≤ limit ∧
    limit - ((pos + 1) - last) < limit - (pos - last) := by
  omega

theorem stop (prior inputs emitted limit : Nat) :
    (prior + inputs + emitted) - (prior + inputs) + 1 = limit ↔
      emitted + 1 = limit := by
  omega

variable {View : Type}

/- The claim is relative to a specific predecessor and its ordered
   transitions. A view can be sufficient for this observation even when
   it cannot reconstruct the next state. The next witness must belong to
   the successor selected by the newly computed result. -/
def certified (step : State → Item → State) (view : State → View)
    (choose : View → Option Item) (s : State) : List View → Prop
  | [] => True
  | v :: vs => v = view s ∧ match choose v with
    | none => vs = []
    | some x => certified step view choose (step s x) vs

def direct (step : State → Item → State) (view : State → View)
    (choose : View → Option Item) (s : State) : Nat → List Item
  | 0 => []
  | n+1 => match choose (view s) with
    | none => []
    | some x => x :: direct step view choose (step s x) n

/- Accumulate predecessor inputs without restoring at each retained
   observation. Restore only if an unresolved successor is requested. -/
def detached (step : State → Item → State) (view : State → View)
    (choose : View → Option Item) (base : State) (pending : List Item)
    (retained : List View) : Nat → List Item
  | 0 => []
  | n+1 => match retained with
    | [] => direct step view choose (pending.foldl step base) (n+1)
    | v :: vs => match choose v with
      | none => []
      | some x => x :: detached step view choose base (pending ++ [x]) vs n

theorem retainedPrefix (step : State → Item → State) (view : State → View)
    (choose : View → Option Item) (base : State) (pending : List Item)
    (retained : List View) (limit : Nat)
    (evidence : certified step view choose (pending.foldl step base) retained) :
    detached step view choose base pending retained limit =
      direct step view choose (pending.foldl step base) limit := by
  induction limit generalizing pending retained with
  | zero => simp only [detached, direct]
  | succ n ih =>
    cases retained with
    | nil => rfl
    | cons v vs =>
      simp only [certified] at evidence
      obtain ⟨rfl, tail⟩ := evidence
      simp only [detached, direct]
      cases h : choose (view (pending.foldl step base)) with
      | none => rfl
      | some x =>
        simp only [h] at tail
        have next := ih (pending ++ [x]) vs
        simp only [List.foldl_append, List.foldl_cons, List.foldl_nil] at next
        exact congrArg (List.cons x) (next tail)

/- An unresolved continuation need only advance the gap after the
   longest justified coordinate. This partition is conditional on both
   candidates being proven prefixes of the same requested history. -/
theorem coverage (live retained requested : Nat)
    (current : live ≤ requested) (archived : retained ≤ requested) :
    let prior := max live retained
    live + (retained - live) = prior ∧
    prior + (requested - prior) = requested := by
  dsimp only
  omega

theorem suffixAdmission (capacity prompt count observed : Nat)
    (fits : prompt ≤ capacity) (limit : count ≤ capacity - prompt + 1)
    (more : observed < count) :
    prompt + observed ≤ capacity ∧
    0 < count - observed ∧
    count - observed ≤ capacity - (prompt + observed) + 1 := by
  omega

#print axioms retainedPrefix
#print axioms coverage
#print axioms suffixAdmission
#print axioms carry
#print axioms consumed
#print axioms canObserve
#print axioms progress
#print axioms feedback
#print axioms stop

end CausalRegions
