import Std

namespace PrefixFold

/- A coordinate source produces the index and factor together. The law is
   polymorphic in the update, including its finite-precision evaluation.
   No associativity, distributivity or identity for an empty sum is used. -/
variable {Index Factor Value State Answer : Type}
variable (produce : Index → Value) (step : State → Value → Factor → State)

def pending (xs : List (Index × Factor)) : List (Value × Factor) :=
  xs.map fun p => (produce p.1, p.2)

def carry (s : State) (xs : List (Index × Factor)) : State :=
  xs.foldl (fun a p => step a (produce p.1) p.2) s

theorem fuse (s : State) (xs : List (Index × Factor)) :
    (pending produce xs).foldl (fun a p => step a p.1 p.2) s =
      carry produce step s xs := by
  induction xs generalizing s with
  | nil => rfl
  | cons x xs ih => exact ih (step s (produce x.1) x.2)

theorem resume (s : State) (earlier suffix : List (Index × Factor)) (observe : State → Answer) :
    observe ((pending produce (earlier ++ suffix)).foldl (fun a p => step a p.1 p.2) s) =
      observe (carry produce step (carry produce step s earlier) suffix) := by
  rw [fuse]
  simp only [carry, List.foldl_append]

/- Partition boundaries may include empty segments. The predecessor is
   passed as the accumulator of the next segment, including its full type. -/
theorem partitions (s : State) (chunks : List (List (Index × Factor))) :
    chunks.foldl (carry produce step) s = carry produce step s chunks.flatten := by
  induction chunks generalizing s with
  | nil => rfl
  | cons x xs ih =>
    rw [List.foldl_cons, ih, List.flatten_cons]
    simp only [carry, List.foldl_append]

end PrefixFold

#print axioms PrefixFold.fuse
#print axioms PrefixFold.resume
#print axioms PrefixFold.partitions
