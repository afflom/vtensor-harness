import Std

namespace Ancestry

/- Access epochs are monotone. A child must be reached through its parent.
   Publication allocates a fresh, strictly larger birth coordinate.
   The external root requires no entry in the ranked relation. -/
variable {α : Type}

def Ranked (parent : α → α → Prop) (birth last : α → Nat) : Prop :=
  ∀ a b, parent a b → birth a < birth b ∧ last b ≤ last a

def Closed (parent : α → α → Prop) (live : α → Prop) : Prop :=
  ∀ a b, parent a b → live b → live a

def First (live : α → Prop) (birth last : α → Nat) (x : α) : Prop :=
  live x ∧ ∀ y, live y → last x < last y ∨ (last x = last y ∧ birth y ≤ birth x)

variable {parent : α → α → Prop} {birth last : α → Nat} {live : α → Prop}

theorem access (h : Ranked parent birth last) (seen : α → Prop) [DecidablePred seen]
    (path : Closed parent seen) (now : Nat) (latest : ∀ y, last y ≤ now) :
    Ranked parent birth (fun y => if seen y then now else last y) := by
  intro a b edge
  obtain ⟨before, recent⟩ := h a b edge
  refine ⟨before, ?_⟩
  by_cases touched : seen b
  · simp [touched, path a b edge touched]
  · by_cases previous : seen a
    · simpa [touched, previous] using latest b
    · simpa [touched, previous] using recent

-- A new root child has no predecessor in the resident set. A deeper
-- child can only be published from a live predecessor touched this epoch.
theorem publish (x : α) (predecessor : α → Prop)
    (h : Ranked parent birth last) (path : Closed parent live)
    (unused : ∀ a, ¬ parent a x)
    (fresh : ∀ y, live y → birth y < birth x)
    (ready : ∀ y, predecessor y → live y ∧ last y = last x) :
    let extended := fun a b => parent a b ∨ (predecessor a ∧ b = x)
    Ranked extended birth last ∧ Closed extended (fun y => live y ∨ y = x) := by
  constructor
  · intro a b edge
    rcases edge with old | ⟨prev, rfl⟩
    · exact h a b old
    · obtain ⟨present, stamp⟩ := ready a prev
      exact ⟨fresh a present, Nat.le_of_eq stamp.symm⟩
  · intro a b edge here
    rcases edge with old | ⟨prev, _⟩
    · rcases here with present | rfl
      · exact Or.inl (path a b old present)
      · exact False.elim (unused a old)
    · exact Or.inl (ready a prev).1

theorem withdraw {x : α} (h : Ranked parent birth last) (path : Closed parent live)
    (victim : First live birth last x) :
    Closed parent (fun y => live y ∧ y ≠ x) := by
  intro a b edge child
  refine ⟨path a b edge child.1, ?_⟩
  rintro rfl
  obtain ⟨earlier, recent⟩ := h a b edge
  have order := victim.2 b child.1
  omega

theorem barrier {x : α} (victim : First live birth last x) (now : Nat)
    (newest : ∀ y, live y → last y ≤ now) (pin : last x = now) :
    ∀ y, live y → last y = now := by
  intro y present
  have order := victim.2 y present
  have bound := newest y present
  omega

theorem preserve {x : α} (now : Nat) (free : last x ≠ now) :
    ∀ y, live y → last y = now → (live y ∧ y ≠ x) := by
  intro y present pinned
  refine ⟨present, ?_⟩
  rintro rfl
  exact free pinned

-- The list is a proof witness. The executable only examines its head
-- before each withdrawal and never constructs a victim list.
def Permitted (birth last : α → Nat) (now : Nat) (live : α → Prop) : List α → Prop
  | [] => True
  | x :: rest => First live birth last x ∧ last x ≠ now ∧
      Permitted birth last now (fun y => live y ∧ y ≠ x) rest

theorem repeated (h : Ranked parent birth last) (now : Nat)
    (xs : List α) (path : Closed parent live) (ok : Permitted birth last now live xs) :
    Closed parent (fun y => live y ∧ y ∉ xs) ∧
    (∀ y, live y → last y = now → y ∉ xs) := by
  induction xs generalizing live with
  | nil => simpa using path
  | cons x rest ih =>
    obtain ⟨first, unpinned, subsequent⟩ := ok
    obtain ⟨closed, safe⟩ := ih (withdraw h path first) subsequent
    constructor
    · simpa only [List.mem_cons, not_or, ← and_assoc] using closed
    · intro y here pinned
      have stays := preserve now unpinned y here pinned
      exact fun member => (List.mem_cons.mp member).elim stays.2 (safe y stays pinned)

#print axioms publish
#print axioms repeated
#print axioms access
#print axioms withdraw
#print axioms barrier
#print axioms preserve
end Ancestry
