import Std

namespace Coordinates

-- Logical addresses have a fixed codomain even when only a prefix of the
-- physical arena is live. A grant is a separate predicate on that address.
def code {k : Nat} : Option (Fin k) → Nat
  | none => 0
  | some x => x.val + 1

def decode (k : Nat) (n : Nat) : Option (Fin k) :=
  match n with
  | 0 => none
  | m + 1 => if h : m < k then some ⟨m,h⟩ else none

theorem inverse {k : Nat} (x : Option (Fin k)) : decode k (code x) = x := by
  cases x with
  | none => rfl
  | some v => simp [decode, code, v.isLt]

-- 'k' is attainable and is the greatest code. This includes k=0.
theorem sufficient (k radix : Nat) :
    (∀ x : Option (Fin k), code x < radix) ↔ k < radix := by
  constructor
  · intro h
    cases k with
    | zero => exact h none
    | succ k => exact h (some ⟨k, Nat.lt_succ_self k⟩)
  · intro fits x
    cases x with
    | none => exact Nat.lt_of_le_of_lt (Nat.zero_le k) fits
    | some v => exact Nat.lt_of_le_of_lt v.isLt fits

-- An indexed update covers installation and withdrawal. The range test
-- also covers arbitrary holes and changes to the active prefix.
def edit {D V : Type} (inside : D → Bool) (values prior : D → V) (i : D) :=
  if inside i then values i else prior i

theorem edit_commutes {D : Type} {k : Nat} (p : D → Bool)
    (a b : D → Option (Fin k)) :
    edit p (code ∘ a) (code ∘ b) = code ∘ edit p a b := by
  funext i
  by_cases h : p i <;> simp [edit,h]

theorem ordered {D : Type} {k : Nat}
    (actions : List ((D → Bool) × (D → Option (Fin k)))) (initial : D → Option (Fin k)) :
    actions.foldl (fun old x => edit x.1 (code ∘ x.2) old) (code ∘ initial) =
    code ∘ actions.foldl (fun old x => edit x.1 x.2 old) initial := by
  induction actions generalizing initial with
  | nil => rfl
  | cons x xs ih => simp only [List.foldl_cons, edit_commutes]; exact ih _

-- The inverse relation uses the other domain. Both lookups, live grant
-- and verification evidence are required even after a physical reload.
theorem authority {d k : Nat}
    (forward : Fin d → Option (Fin k)) (back : Fin k → Option (Fin d))
    (allow : Fin d → Fin k → Prop) (live : Fin k → Prop)
    (page : Fin d) (slot : Fin k) :
    (decode k ((code ∘ forward) page) = some slot ∧ live slot ∧
     decode d ((code ∘ back) slot) = some page ∧ allow page slot) ↔
    (forward page = some slot ∧ live slot ∧ back slot = some page ∧ allow page slot) := by
  simp only [Function.comp_apply, inverse]

#print axioms inverse
#print axioms sufficient
#print axioms edit_commutes
#print axioms ordered
#print axioms authority
end Coordinates
