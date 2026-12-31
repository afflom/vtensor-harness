import Std

namespace Control

/- A transfer has a finite return path when it is a base return, or
   when every premise of one of its alternatives has such a path.
   A conditional has two alternatives. A returning call needs both
   callee and continuation. Unknown indirect exits are potential returns. -/
variable {Site : Type}

structure Graph (Site : Type) where
  base : Site → Prop
  rule : Site → List Site → Prop

inductive Returns (g : Graph Site) : Site → Prop where
  | base {x} : g.base x → Returns g x
  | step {x xs} : g.rule x xs → (∀ y ∈ xs, Returns g y) → Returns g x

structure Certificate (g : Graph Site) (seen : Site → Prop) (rank : Site → Nat) : Prop where
  base : ∀ x, g.base x → seen x
  closed : ∀ x xs, g.rule x xs → (∀ y ∈ xs, seen y) → seen x
  founded : ∀ x, seen x → g.base x ∨
    ∃ xs, g.rule x xs ∧ (∀ y ∈ xs, seen y ∧ rank y < rank x)

variable {g : Graph Site} {seen : Site → Prop} {rank : Site → Nat}

theorem covered (c : Certificate g seen rank) {x} (path : Returns g x) : seen x := by
  induction path with
  | base present => exact c.base _ present
  | step relation _ ih => exact c.closed _ _ relation ih

theorem justified (c : Certificate g seen rank) (x) (present : seen x) : Returns g x := by
  suffices ∀ n y, rank y < n → seen y → Returns g y from
    this (rank x + 1) x (by omega) present
  intro n
  induction n with
  | zero => intro y h; omega
  | succ n ih =>
    intro y bound known
    rcases c.founded y known with direct | ⟨xs, relation, lower⟩
    · exact .base direct
    · apply Returns.step relation
      intro z member
      obtain ⟨available, earlier⟩ := lower z member
      exact ih z (by omega) available

theorem exactSet (c : Certificate g seen rank) (x) : seen x ↔ Returns g x :=
  ⟨justified c x, covered c⟩

theorem terminal (c : Certificate g seen rank) (target) (absent : ¬seen target) :
    ¬Returns g target := fun path => absent (covered c path)

#print axioms covered
#print axioms justified
#print axioms exactSet
#print axioms terminal

/- Each CPU starts with no outstanding continuations. Register jumps
   preserve the stack, and only the top continuation may be resumed.
   The archived per-PC counters are necessary consequences of a trace.
   They do not by themselves certify return order. -/
inductive History : List Site → List Site → List Site → Prop where
  | start : History [] [] []
  | call {calls resumed stack} (k : Site) :
      History calls resumed stack → History (k :: calls) resumed (k :: stack)
  | resume {calls resumed stack} (k : Site) :
      History calls resumed (k :: stack) → History calls (k :: resumed) stack
  | jump {calls resumed stack} :
      History calls resumed stack → History calls resumed stack

theorem conserved [DecidableEq Site] {calls resumed stack : List Site}
    (h : History calls resumed stack) (k : Site) :
    calls.count k = resumed.count k + stack.count k := by
  induction h with
  | start => rfl
  | call dest _ ih =>
    by_cases e : dest = k <;> simp [e, ih, Nat.add_assoc]
  | resume dest _ ih =>
    by_cases e : dest = k <;> simp [e] at * <;> omega
  | jump _ ih => exact ih

#print axioms conserved

end Control
