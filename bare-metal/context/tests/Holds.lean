import Std

namespace Holds

-- An incidence names a use of one exact view. Permissions may change
-- independently of outstanding ownership. Other views have their own lists.
structure Use where
  permit : Bool
  ready : Bool
  held : Bool

def eligible (u : Use) := u.permit && u.ready
def pinned (xs : List Use) := xs.any Use.held
def demand (xs : List Use) := xs.any eligible
def prepare (xs : List Use) (verified : Bool) :=
  demand xs && !pinned xs && !verified

-- A single scoped pin is the existential projection of all live borrowers.
-- Once a callback joins, it can retire precisely its own contribution.
theorem split (xs ys : List Use) :
    pinned (xs ++ ys) = (pinned xs || pinned ys) ∧
    demand (xs ++ ys) = (demand xs || demand ys) := by
  simp [pinned, demand]

theorem withdrawal (xs : List Use) (keep : Use → Bool) :
    pinned (xs.map fun u => {u with permit := keep u}) = pinned xs := by
  induction xs with
  | nil => rfl
  | cons a xs ih =>
    unfold pinned at *
    simp only [List.map_cons, List.any_cons, ih]

theorem outstanding (xs : List Use) (u : Use) (mem : u ∈ xs)
    (live : u.held = true) (verified : Bool) :
    pinned xs = true ∧ prepare xs verified = false := by
  have pin : pinned xs = true := List.any_eq_true.mpr ⟨u, mem, live⟩
  simp [prepare, pin]

-- A join may retire an arbitrary subfamily. A sibling's live read blocks
-- reclamation even if none of its permissions remain.
theorem join (left right : List Use) (done : pinned left = false) :
    pinned (left ++ right) = pinned right := by
  simp [(split left right).1, done]

-- Packed target coordinates form a disjoint partition. Gaps in logical
-- sources are allowed. A source and its destination have equal cardinality.
theorem packed (capacity pages first count endOfPrior offset : Nat)
    (ordered : endOfPrior ≤ first) (source : first + count ≤ capacity)
    (target : offset + count ≤ pages) (i : Nat) (within : i < count) :
    endOfPrior ≤ first + i ∧ first + i < capacity ∧
    offset ≤ offset + i ∧ offset + i < pages := by omega

theorem exact (width cursor i : Nat) :
    (i < cursor + width) ↔ (i < cursor ∨ (cursor ≤ i ∧ i - cursor < width)) := by omega

theorem disjoint (width cursor i j : Nat) (earlier : i < cursor)
    (_later : j < width) : i ≠ cursor + j := by omega

#print axioms split
#print axioms withdrawal
#print axioms outstanding
#print axioms join
#print axioms packed
#print axioms exact
#print axioms disjoint

end Holds
