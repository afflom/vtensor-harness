import Std

namespace CausalProduct

variable {Input Stored State Effect Value : Type}

/- Constructors preserve a causal effect when the recovered product is a
   sufficient argument to its transition on every admissible predecessor. -/
theorem replayTrace (record : Input → Stored)
    (fresh : State → Input → State) (replay : State → Stored → State)
    (valid : ∀ s x, replay s (record x) = fresh s x)
    (items : List Input) (initial : State) :
    (items.map record).foldl replay initial = items.foldl fresh initial := by
  induction items generalizing initial with
  | nil => rfl
  | cons x xs ih =>
    change (xs.map record).foldl replay (replay initial (record x)) =
      xs.foldl fresh (fresh initial x)
    rw [valid]
    exact ih _

/- A common initial segment may be factored once without exchanging any
   pair of effects. Neither associativity nor commutativity is assumed. -/
theorem orderedExtension (step : State → Effect → State) (start : State)
    (base extra : List Effect) :
    (base ++ extra).foldl step start = extra.foldl step (base.foldl step start) := by
  induction base generalizing start with
  | nil => rfl
  | cons x xs ih => exact ih (step start x)

/- Reconstruct both oriented inputs from a single contiguous product.
   The split coordinate is the width of the first view. -/
theorem pairInverse (first second : List Value) :
    ((first ++ second).take first.length, (first ++ second).drop first.length) =
      (first, second) := by
  induction first with
  | nil => rfl
  | cons x xs ih =>
    exact congrArg (fun p : List Value × List Value => (x :: p.1,p.2)) ih

/- Invertibility is sufficient for arbitrary consumers, including consumers
   whose read set depends on the predecessor. -/
theorem preserve (pack : Input → Stored) (recover : Stored → Input)
    (inverse : ∀ x, recover (pack x) = x) (step : State → Input → State)
    (inputs : List Input) (s : State) :
    (inputs.map pack).foldl (fun a b => step a (recover b)) s = inputs.foldl step s :=
  replayTrace pack step _ (fun a x => congrArg (step a) (inverse x)) inputs s

/- A window observes newest coordinates first. Once the suffix contains
   enough fresh values, an older history cannot influence a later tap. -/
theorem suffixIndependent (newest earlier other : List Value) (keep : Nat)
    (covered : keep ≤ newest.length) :
    (newest ++ earlier).take keep = (newest ++ other).take keep := by
  induction keep generalizing newest with
  | zero => rfl
  | succ k ih =>
    cases newest with
    | nil => exact False.elim (Nat.not_succ_le_zero k covered)
    | cons x xs =>
      exact congrArg (List.cons x) (ih xs (Nat.le_of_succ_le_succ covered))

/- Discarding old coordinates after each update agrees with reading the
   same window directly from the whole history. -/
theorem windowComposition (newest earlier : List Value) (keep room : Nat)
    (fits : keep ≤ room) :
    (newest ++ earlier.take room).take keep = (newest ++ earlier).take keep := by
  induction keep generalizing newest earlier room with
  | zero => rfl
  | succ k ih =>
    cases newest with
    | cons x xs =>
      exact congrArg (List.cons x) (ih xs earlier room (Nat.le_of_succ_le fits))
    | nil =>
      cases room with
      | zero => exact False.elim (Nat.not_succ_le_zero k fits)
      | succ r =>
        cases earlier with
        | nil => rfl
        | cons x xs =>
          exact congrArg (List.cons x) (ih [] xs r (Nat.le_of_succ_le_succ fits))

end CausalProduct

#print axioms CausalProduct.replayTrace
#print axioms CausalProduct.orderedExtension
#print axioms CausalProduct.pairInverse
#print axioms CausalProduct.preserve

#print axioms CausalProduct.suffixIndependent
#print axioms CausalProduct.windowComposition
