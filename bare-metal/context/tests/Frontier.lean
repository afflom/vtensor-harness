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

#print axioms carry
#print axioms consumed
#print axioms canObserve
#print axioms progress
#print axioms feedback
#print axioms stop

end CausalRegions
