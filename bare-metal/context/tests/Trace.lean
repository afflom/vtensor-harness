import Std

namespace Trace

-- The state includes the instruction pointer and the ordered history.
-- Each transition gets the same arbitrary environment reply. On leaving
-- a verified region control is handed back to its caller. No termination
-- hypothesis or upper bound on the number of transitions is needed.
variable {State Reply Event : Type}
abbrev Step (S R E : Type) := S → R → Option (E × S)

def run (step : Step State Reply Event) (s : State) : List Reply → List Event × State
  | [] => ([], s)
  | r :: rs =>
    match step s r with
    | none => ([], s)
    | some (e, t) =>
      let (es, u) := run step t rs
      (e :: es, u)

theorem equivalent (a b : Step State Reply Event)
    (agree : ∀ s r, a s r = b s r) (s : State) (rs : List Reply) :
    run a s rs = run b s rs := by
  induction rs generalizing s with
  | nil => rfl
  | cons r rs ih =>
    rw [run, run, agree]
    cases b s r with
    | none => rfl
    | some pair =>
      cases pair
      simp only [ih]

-- A checked instruction may update volatile operands. Any projection
-- left intact by each successful step survives every finite execution,
-- including a prefix ending in a blocked step.
theorem frame {Resource : Type} (step : Step State Reply Event) (view : State → Resource)
    (keeps : ∀ s r e t, step s r = some (e,t) → view t = view s)
    (s : State) (rs : List Reply) : view (run step s rs).2 = view s := by
  induction rs generalizing s with
  | nil => rfl
  | cons r rs ih =>
    rw [run]
    cases h : step s r with
    | none => rfl
    | some pair =>
      obtain ⟨e,t⟩ := pair
      exact (ih t).trans (keeps s r e t h)

#print axioms frame
#print axioms equivalent
end Trace
