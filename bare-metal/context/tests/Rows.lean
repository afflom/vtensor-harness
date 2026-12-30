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

/- Scratch elimination. R may be a private register tuple, an array or
   any other backing. Every coordinate must agree at every step, even
   when the representation changes. No condition on the finalizer. -/
theorem allocation {I R B A S Y : Type} (prepare : B → A)
    (step : I → S → A → S) (read : R → I → S) (advance : R → B → R)
    (realizes : ∀ r b i, read (advance r b) i = step i (read r i) (prepare b))
    (finish : S → Y) (xs : List B) (initial : R) (i : I) :
    finish (read (xs.foldl advance initial) i) =
    finish (xs.foldl (fun s raw => step i s (prepare raw)) (read initial i)) := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih =>
    simp only [List.foldl_cons]
    rw [ih, realizes]

/- Worker slices use the same coordinate irrespective of which other
   consumers run. Adjacent nonempty grants share no mutable state. -/
theorem disjoint (a b width i j : Nat) (lt : a < b) (inside : i < width) :
    a * width + i < b * width + j := by
  have h : (a + 1) * width ≤ b * width := Nat.mul_le_mul_right width lt
  rw [Nat.add_mul, Nat.one_mul] at h
  omega

/- A use stream may interleave arbitrary guarded computations and
   immutable operands. Agreement is required at every admitted address,
   including aliases. No hypothesis on order, reachability or effects of
   the dynamic steps, which still receive the actual evolving state. -/
theorem activation {I D S A : Type}
    (linked : I → A) (observe : S → I → A)
    (stable : ∀ s i, linked i = observe s i)
    (consume : S → A → S) (dynamic : S → D → S)
    (uses : List (Sum I D)) (initial : S) :
    uses.foldl (fun s use => Sum.elim (fun i => consume s (linked i)) (dynamic s) use) initial =
    uses.foldl (fun s use => Sum.elim (fun i => consume s (observe s i)) (dynamic s) use) initial := by
  induction uses generalizing initial with
  | nil => rfl
  | cons use rest ih =>
    simp only [List.foldl_cons]
    rw [ih]
    cases use with
    | inl i => simp [stable initial i]
    | inr d => rfl

end Rows
#print axioms Rows.transpose
#print axioms Rows.stream
#print axioms Rows.segmented
#print axioms Rows.equivalent
#print axioms Rows.allocation
#print axioms Rows.disjoint
#print axioms Rows.activation
