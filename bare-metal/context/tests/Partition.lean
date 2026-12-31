import Std

namespace Partition

/- A transition supplies an observable action and its successor. For the
   scanner the action includes the decision to commit, with reset as
   the successor. Exhaustion is a distinct observation, never implicit at
   a transport boundary. -/
structure Machine (Q A E F : Type) where
  step : Q → A → E × Q
  finish : Q → F

variable {Q A R B E F : Type}

def run (m : Machine Q A E F) (s : Q) : List A → List E × Q
  | [] => ([], s)
  | a :: xs =>
    let (e, next) := m.step s a
    let (events, endState) := run m next xs
    (e :: events, endState)

def chunks (m : Machine Q A E F) (s : Q) : List (List A) → List E × Q
  | [] => ([], s)
  | part :: rest =>
    let (here, next) := run m s part
    let (later, endState) := chunks m next rest
    (here ++ later, endState)

def observe (m : Machine Q A E F) (s : Q) (xs : List A) : List E × F :=
  let (events, endState) := run m s xs
  (events, m.finish endState)

theorem append (m : Machine Q A E F) (s : Q) (xs ys : List A) :
    run m s (xs ++ ys) =
      let (front, next) := run m s xs
      let (back, last) := run m next ys
      (front ++ back, last) := by
  induction xs generalizing s with
  | nil => simp [run]
  | cons a xs ih => simp [run, ih]

theorem continuous (m : Machine Q A E F) (s : Q) (parts : List (List A)) :
    chunks m s parts = run m s parts.flatten := by
  induction parts generalizing s with
  | nil => rfl
  | cons part rest ih => simp [chunks, ih, append]

variable {m : Machine Q A E F} {n : Machine R B E F} {q : Q → R} {alphabet : A → B}

structure Simulation (m : Machine Q A E F) (n : Machine R B E F)
    (q : Q → R) (alphabet : A → B) : Prop where
  transfer : ∀ s a, n.step (q s) (alphabet a) =
    ((m.step s a).1, q (m.step s a).2)
  finish : ∀ s, n.finish (q s) = m.finish s

theorem liftRun (h : Simulation m n q alphabet) (s : Q) (xs : List A) :
    run n (q s) (xs.map alphabet) =
      ((run m s xs).1, q (run m s xs).2) := by
  induction xs generalizing s with
  | nil => rfl
  | cons a xs ih => simp [run, h.transfer, ih]

theorem equivalent (h : Simulation m n q alphabet) (s : Q) (xs : List A) :
    observe n (q s) (xs.map alphabet) = observe m s xs := by
  simp [observe, liftRun h, h.finish]

theorem arbitraryDelivery (h : Simulation m n q alphabet) (s : Q)
    (parts : List (List A)) :
    let (events, last) := chunks n (q s) (parts.map (List.map alphabet))
    (events, n.finish last) = observe m s parts.flatten := by
  rw [continuous, ← List.map_flatten]
  exact equivalent h s parts.flatten

#print axioms append
#print axioms continuous
#print axioms liftRun
#print axioms equivalent
#print axioms arbitraryDelivery

end Partition
