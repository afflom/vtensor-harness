import Std

namespace OrderedDomain

variable {Item Result State : Type}

/- A requested suffix is a view of an ordered state scan.  Skipping a
   result never skips the corresponding state transition. -/
def run (next : State → Item → State) (read : State → Item → Result)
    (s : State) (skip : Nat) : List Item → State × List Result
  | [] => (s, [])
  | x :: xs =>
    let rest := run next read (next s x) (skip - 1) xs
    (rest.1, if skip = 0 then read s x :: rest.2 else rest.2)

theorem suffix (next : State → Item → State) (read : State → Item → Result)
    (s : State) (skip : Nat) (xs : List Item) :
    run next read s skip xs =
      (xs.foldl next s, (run next read s 0 xs).2.drop skip) := by
  induction xs generalizing s skip with
  | nil => simp [run]
  | cons x xs ih =>
    cases skip with
    | zero =>
      have h := congrArg Prod.fst (ih (next s x) 0)
      simp only [run, Nat.zero_sub, List.foldl_cons, List.drop_zero]
      rw [show (run next read (next s x) 0 xs).1 = xs.foldl next (next s x) from h]
    | succ n =>
      simp only [run, Nat.succ_ne_zero, ↓reduceIte, Nat.add_one_sub_one,
        Nat.zero_sub, List.foldl_cons, List.drop_succ_cons]
      exact ih _ n

theorem size (next : State → Item → State) (read : State → Item → Result)
    (s : State) (xs : List Item) : (run next read s 0 xs).2.length = xs.length := by
  induction xs generalizing s with
  | nil => rfl
  | cons x xs ih => simp [run, ih]

theorem cardinality (next : State → Item → State) (read : State → Item → Result)
    (s : State) (xs : List Item) (requested : Nat) (h : requested ≤ xs.length) :
    (run next read s (xs.length - requested) xs).2.length = requested := by
  rw [suffix]
  simp only [List.length_drop, size]
  omega

/- Restoration starts at the exact predecessor. Each published coordinate
   belongs to the complete transition chain of the selected branch. -/
theorem resume (step : State → Item → State) (s : State) (prior more : List Item) :
    ((prior ++ more).drop prior.length).foldl step (prior.foldl step s) =
      (prior ++ more).foldl step s := by
  simp [List.foldl_append]

theorem aligned (a : List Item) (b : List State) (full : a.length = b.length) :
    (a.zip b).length = a.length ∧ (a.zip b).length = b.length := by
  simp [full]

/- If all prior results are consumed, restoring just the predecessor
   state preserves both the requested suffix and the outgoing state.
   There is no condition on the values of the new inputs. -/
theorem frontier (next : State → Item → State) (read : State → Item → Result)
    (s : State) (prior fresh : List Item) (skip : Nat) :
    run next read s (prior.length + skip) (prior ++ fresh) =
      run next read (prior.foldl next s) skip fresh := by
  induction prior generalizing s with
  | nil => simp
  | cons x xs ih =>
    rw [List.length_cons, Nat.succ_add, List.cons_append, run]
    simp only [Nat.succ_ne_zero, ↓reduceIte, Nat.add_one_sub_one, List.foldl_cons]
    exact ih _

/- Each effect can refuse an edge. A completed prefix is still ordered
   and is the only projection permitted through that barrier. -/
def accepted (apply : State → Item → Option State) (s : State) :
    List Item → List Item
  | [] => []
  | x :: xs => match apply s x with
    | none => []
    | some t => x :: accepted apply t xs

theorem barrier (apply : State → Item → Option State) (s : State) (xs : List Item) :
    ∃ rest, xs = accepted apply s xs ++ rest := by
  induction xs generalizing s with
  | nil => exact ⟨[], rfl⟩
  | cons x xs ih =>
    cases h : apply s x with
    | none => exact ⟨x :: xs, by simp [accepted, h]⟩
    | some t =>
      obtain ⟨rest, eq⟩ := ih t
      exact ⟨rest, by simp [accepted, h, ← eq]⟩

#print axioms frontier
#print axioms barrier
#print axioms suffix
#print axioms cardinality
#print axioms resume
#print axioms aligned
end OrderedDomain
