import Std

namespace Rows

/- Traversing an encoded row once across independent activations preserves
   each consumer's exact sequence of updates. Neither associativity nor an
   exact-real interpretation of floating-point arithmetic is required. -/
theorem transpose {I B A S : Type} (prepare : B → A)
    (step : I → S → A → S) (xs : List B) (initial : I → S) (i : I) :
    (xs.foldl (fun states raw =>
       let coefficient := prepare raw
       fun j => step j (states j) coefficient) initial) i =
    xs.foldl (fun state raw => step i state (prepare raw)) (initial i) := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih => exact ih (fun j => step j (initial j) (prepare b))

/- A scalar stream can be consumed directly. This equivalence also applies
   to representations whose observed value is an ordered tuple of integer
   contributions. The compared prefix may have an arbitrary prior state. -/
theorem stream {B A S : Type} (observe : B → A) (step : S → A → S)
    (xs : List B) (initial : S) :
    xs.foldl (fun state unit => step state (observe unit)) initial =
    (xs.map observe).foldl step initial := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih => exact ih (step initial (observe b))

/- Cutting the stream into physical segments never licenses an intermediate
   finalization. The continuation consumes the full state of the prefix. -/
theorem segmented {B S Y : Type} (step : S → B → S) (finish : S → Y)
    (xs ys : List B) (initial : S) :
    finish ((xs ++ ys).foldl step initial) =
    finish (ys.foldl step (xs.foldl step initial)) := by
  rw [List.foldl_append]

/- A signature that omits some state may change the meaning of the next
   operation. Replacing a representation requires pointwise equality of
   the induced state transition on the full admitted domain. -/
theorem equivalent {B A C S : Type} (left : B → A) (right : B → C)
    (step : S → A → S) (other : S → C → S)
    (agree : ∀ s b, step s (left b) = other s (right b))
    (xs : List B) (initial : S) :
    (xs.map left).foldl step initial = (xs.map right).foldl other initial := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih =>
    simp only [List.map_cons, List.foldl_cons]
    rw [agree]
    exact ih _

end Rows
#print axioms Rows.transpose
#print axioms Rows.stream
#print axioms Rows.segmented
#print axioms Rows.equivalent
