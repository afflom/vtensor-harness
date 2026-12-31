import Std

namespace ObservationScope

/- A result can use an operand either locally or via a path of delegated
   observations. Only the local predicate authorizes a physical read. -/
variable {Observation Port : Type}
variable (direct : Observation → Port → Prop) (child : Observation → Observation → Prop)

inductive Needs (port : Port) : Observation → Prop where
  | read {owner} : direct owner port → Needs port owner
  | delegate {owner next} : child owner next → Needs port next → Needs port owner

/- Any reservation containing direct reads and closed under delegation
   covers every required port. No bound on depth or branching is used. -/
theorem least (reserve : Observation → Port → Prop)
    (localGrant : ∀ o p, direct o p → reserve o p)
    (step : ∀ o n p, child o n → reserve n p → reserve o p)
    {o p} (h : Needs direct child p o) : reserve o p := by
  induction h with
  | read h => exact localGrant _ _ h
  | delegate h _ ih => exact step _ _ _ h ih

/- The rank is the index in the emitted child-before-parent order. The
   kernel of the replay is just set union. Equal, shared or repeated
   operands have exactly one membership fact. -/
theorem exactCoverage (reserve : Observation → Port → Prop)
    (rank : Observation → Nat)
    (ordered : ∀ o n, child o n → rank n < rank o)
    (join : ∀ o p, reserve o p ↔ direct o p ∨ ∃ n, child o n ∧ reserve n p)
    (o : Observation) (p : Port) : reserve o p ↔ Needs direct child p o := by
  constructor
  · suffices ∀ k : Nat, ∀ v, rank v = k → reserve v p → Needs direct child p v from
      this (rank o) o rfl
    intro k
    induction k using Nat.strongRecOn with
    | ind k ih =>
      intro v eq grant
      rcases (join v p).mp grant with h | ⟨n, edge, held⟩
      · exact .read h
      · exact .delegate edge (ih (rank n) (eq ▸ ordered v n edge) n rfl held)
  · exact least direct child reserve
      (fun v q h => (join v q).mpr (.inl h))
      (fun v n q edge grant => (join v q).mpr (.inr ⟨n, edge, grant⟩))

theorem scopeSeparation {parent target port}
    (edge : child parent target) (used : Needs direct child port target)
    (absent : ¬ direct parent port) :
    Needs direct child port parent ∧ ¬ direct parent port :=
  ⟨.delegate edge used, absent⟩

theorem rejectCycle (rank : Observation → Nat)
    (ordered : ∀ o n, child o n → rank n < rank o)
    {o n} (path : Relation.TransGen child o n) : o ≠ n := by
  have decreases : rank n < rank o := by
    induction path with
    | single e => exact ordered _ _ e
    | tail _ e ih => exact Nat.lt_trans (ordered _ _ e) ih
  intro same
  subst n
  exact Nat.lt_irrefl _ decreases

end ObservationScope

#print axioms ObservationScope.least
#print axioms ObservationScope.exactCoverage
#print axioms ObservationScope.scopeSeparation
#print axioms ObservationScope.rejectCycle
