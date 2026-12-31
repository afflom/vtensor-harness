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

-- Sharing is conditional on the whole observation (including its
-- evidence), even if a consumer asks only for the chosen coordinate.
def demand (saved : Option Item) (run : Unit → Item) : Item × Nat :=
  match saved with
  | none => (run (), 1)
  | some v => (v, 0)

theorem resolution (saved : Option Item) (run : Unit → Item)
    (valid : ∀ v, saved = some v → v = run ()) (consume : Item → State) :
    consume (demand saved run).1 = consume (run ()) ∧
    (demand saved run).2 = if saved.isSome then 0 else 1 := by
  cases saved with
  | none => exact ⟨rfl, rfl⟩
  | some v => exact ⟨congrArg consume (valid v rfl), rfl⟩

-- The comparator is a total preorder on the admitted numerical domain.
-- Membership precludes invented coordinates. Dominance includes the
-- coordinate tie break, which distinguishes equal numerical values.
def select (prior : Item → Item → Bool) (a b : Item) :=
  if prior b a then b else a

theorem orderedChoice (prior : Item → Item → Bool)
    (total : ∀ x y, prior x y = true ∨ prior y x = true)
    (trans : ∀ x y z, prior x y = true → prior y z = true → prior x z = true)
    (first : Item) (rest : List Item) :
    let w := rest.foldl (select prior) first
    w ∈ first :: rest ∧ ∀ x ∈ first :: rest, prior w x = true := by
  induction rest generalizing first with
  | nil =>
    exact ⟨List.mem_cons_self, by
      intro x hx
      simp only [List.mem_singleton] at hx
      subst x
      exact (total first first).elim id id⟩
  | cons b bs ih =>
    let next := select prior first b
    have facts : (next = first ∨ next = b) ∧ prior next first = true ∧ prior next b = true := by
      dsimp only [next, select]
      split
      · exact ⟨Or.inr rfl, by assumption, (total b b).elim id id⟩
      · exact ⟨Or.inl rfl, (total first first).elim id id,
          (total first b).resolve_right (by assumption)⟩
    obtain ⟨member, wins⟩ := ih next
    have chosen := wins next List.mem_cons_self
    constructor
    · rcases List.mem_cons.mp member with h|h
      · exact List.mem_cons.mpr (facts.1.imp (h.trans ·) (fun e => List.mem_cons.mpr (Or.inl (h.trans e))))
      · exact List.mem_cons_of_mem _ (List.mem_cons_of_mem _ h)
    · intro x hx
      rcases List.mem_cons.mp hx with rfl|hx
      · exact trans _ _ _ chosen facts.2.1
      rcases List.mem_cons.mp hx with rfl|hx
      · exact trans _ _ _ chosen facts.2.2
      exact wins x (List.mem_cons_of_mem _ hx)

-- A batch can contain both established and unresolved values. Correctness
-- requires the realization of the missing subsequence in demand order.
-- An exhausted or surplus result stream cannot discharge that obligation.
def missing (known : Item → Option State) (xs : List Item) :=
  xs.filter fun x => (known x).isNone

def compose (known : Item → Option State) :
    List Item → List State → Option (List State)
  | [], [] => some []
  | [], _ :: _ => none
  | x :: xs, ys =>
    match known x with
    | some v => (compose known xs ys).map (List.cons v)
    | none => match ys with
      | [] => none
      | v :: vs => (compose known xs vs).map (List.cons v)

theorem orderedResolution (known : Item → Option State) (run : Item → State)
    (valid : ∀ x v, known x = some v → v = run x)
    (xs : List Item) (ys : List State) :
    compose known xs ys = some (xs.map run) ↔ ys = (missing known xs).map run := by
  induction xs generalizing ys with
  | nil => cases ys <;> simp [compose, missing]
  | cons x xs ih =>
    cases h : known x with
    | none =>
      cases ys with
      | nil => simp [compose, h, missing]
      | cons y ys =>
        specialize ih ys
        unfold missing at *
        simp [compose, h, Option.map_eq_some_iff, ih]
        exact and_comm
    | some v =>
      specialize ih ys
      unfold missing at *
      simp [compose, h, valid x v h, Option.map_eq_some_iff, ih]

#print axioms orderedResolution
#print axioms resolution
#print axioms orderedChoice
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
