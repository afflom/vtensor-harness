import Std
import Residues

namespace Continuation

/- A packet view is independent of the identities or number of consumers.
   The scalar indices are arbitrary naturals. A local gain, tap and lane
   correspond to exactly the flattened addresses read after specialization. -/
structure Access where
  consumer : Nat
  group : Nat
  coefficient : Nat
  activation : Nat
  gain : Nat
  lane : Nat

structure Local where
  segment : Nat
  tap : Nat
  lane : Nat

def coordinates (taps lanes : Nat) (p : Local) :=
  (p.segment * taps + p.tap) * lanes + p.lane

def symbolic (c g segments taps lanes : Nat) (p : Local) : Access :=
  ⟨c,g,coordinates taps lanes p,
   ((g * segments + p.segment) * taps + p.tap) * lanes + p.lane,
   g * segments + p.segment,p.lane⟩

def fixed (c g origin multiplier taps lanes : Nat) (p : Local) : Access :=
  ⟨c,g,coordinates taps lanes p,origin + coordinates taps lanes p,
   multiplier + p.segment,p.lane⟩

theorem sameRead (c g s t l : Nat) :
    fixed c g (g * (s * t * l)) (g * s) t l = symbolic c g s t l := by
  funext p
  simp only [fixed,symbolic,coordinates,Residues.origin]

/- Preserve the tree itself. A nonlinear update, precision boundary or
   noncommutative combiner cannot distinguish the two representations. -/
inductive Tree (α : Type) where
  | leaf (a : α)
  | join (left right : Tree α)

def project {α β : Type} (f : α → β) : Tree α → Tree β
  | .leaf a => .leaf (f a)
  | .join a b => .join (project f a) (project f b)

theorem history {State : Type} (c s t l : Nat) (groups : List Nat)
    (terms : List (Tree Local)) (step : State → Tree Access → State) (start : State) :
    groups.foldl (fun a g =>
      (terms.map (project (fixed c g (g * (s * t * l)) (g * s) t l))).foldl step a) start =
    groups.foldl (fun a g =>
      (terms.map (project (symbolic c g s t l))).foldl step a) start := by
  simp only [sameRead]

/- Authorization is equality on all other inputs, including the authority
   itself. This theorem assumes faithful encoding of the complete record.
   No injectivity of a finite digest is asserted. -/
structure Grant (A B : Type) where
  common : A
  realizations : List B

def permitted {A B : Type} (grant : Grant A B) (record : A × B) :=
  record.1 = grant.common ∧ record.2 ∈ grant.realizations

theorem rejectChange {A B : Type} (g h : Grant A B) (x : A × B)
    (accepted : permitted g x) (changed : g.common ≠ h.common) :
    ¬ permitted h x := by
  intro admitted
  exact changed (accepted.1.symm.trans admitted.1)

theorem substitute {A B : Type} (g : Grant A B) (x : A × B) (y : B)
    (accepted : permitted g x) (member : y ∈ g.realizations) :
    permitted g (x.1, y) := ⟨accepted.1,member⟩

end Continuation

#print axioms Continuation.sameRead
#print axioms Continuation.history
#print axioms Continuation.rejectChange
#print axioms Continuation.substitute
