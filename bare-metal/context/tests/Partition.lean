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

/- The validation barrier is a separate observation. Neither a finalization
   failure nor a transport boundary is a publication of the provisional list. -/
variable {S : Type}

def commit (admitted : F → Bool) (publish : S → List E → S) (old : S)
    (result : List E × F) : S :=
  if admitted result.2 then publish old result.1 else old

theorem privateFailure (admitted : F → Bool) (publish : S → List E → S)
    (old : S) (events : List E) (status : F) (h : admitted status = false) :
    commit admitted publish old (events, status) = old := by
  simp [commit, h]

theorem sameCommit (h : Simulation m n q alphabet) (s : Q)
    (parts : List (List A)) (admitted : F → Bool)
    (publish : S → List E → S) (old : S) :
    commit admitted publish old
      (let (events, last) := chunks n (q s) (parts.map (List.map alphabet))
       (events, n.finish last)) =
    commit admitted publish old (observe m s parts.flatten) := by
  exact congrArg (commit admitted publish old) (arbitraryDelivery h s parts)

/- A cached subtree can be retained when its leaf dependencies
   have not changed, or another equality proof is available. No balancing,
   shape or commutativity hypothesis is required. -/
inductive Tree (I : Type) where
  | leaf : I → Tree I
  | fork : Tree I → Tree I → Tree I

variable {I V : Type}

def fold (join : V → V → V) (values : I → V) : Tree I → V
  | .leaf i => values i
  | .fork l r => join (fold join values l) (fold join values r)

def affected (changed : I → Bool) : Tree I → Bool
  | .leaf i => changed i
  | .fork l r => affected changed l || affected changed r

variable (join : V → V → V) (old next : I → V) (changed : I → Bool)

theorem unchanged (same : ∀ i, changed i = false → old i = next i)
    (t : Tree I) (clean : affected changed t = false) :
    fold join old t = fold join next t := by
  induction t with
  | leaf i => exact same i clean
  | fork l r il ir =>
    simp [affected] at clean
    simp [fold, il clean.1, ir clean.2]

def repair (cached : Tree I → V) : Tree I → V
  | .leaf i => next i
  | .fork l r =>
    if affected changed (.fork l r) then
      join (repair cached l) (repair cached r)
    else cached (.fork l r)

theorem repairExact (same : ∀ i, changed i = false → old i = next i)
    (cached : Tree I → V) (valid : ∀ t, cached t = fold join old t)
    (t : Tree I) : repair join next changed cached t = fold join next t := by
  induction t with
  | leaf _ => rfl
  | fork l r il ir =>
    cases h : affected changed (.fork l r) with
    | false =>
      rw [repair, if_neg (by simp [h]), valid]
      exact unchanged join old next changed same _ h
    | true => simp [repair, h, il, ir, fold]

#print axioms privateFailure
#print axioms sameCommit
#print axioms unchanged
#print axioms repairExact

end Partition
