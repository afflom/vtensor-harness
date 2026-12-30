import Std

namespace Observations

/- A finite enumeration of fact identities gives the cardinality of each
   predecessor set by filtering. Each edge extends the set strictly when
   closure is transitive and a fact is never its own predecessor. -/
theorem ordered {α : Type} (domain : List α) (p q : α → Bool) (prior : α)
    (all : ∀ x, p x = true → q x = true)
    (known : prior ∈ domain) (included : q prior = true) (acyclic : p prior = false) :
    (domain.filter p).length < (domain.filter q).length := by
  have nested : (domain.filter q).filter p = domain.filter p := by
    rw [List.filter_filter]
    apply List.filter_congr
    intro x _
    cases hx : p x with
    | false => simp
    | true => simp [all x hx]
  have sub : (domain.filter p).Sublist (domain.filter q) := by
    have h : ((domain.filter q).filter p).Sublist (domain.filter q) := List.filter_sublist
    rwa [nested] at h
  have h := sub.length_le
  have apart : (domain.filter p).length ≠ (domain.filter q).length := by
    intro e
    have hp : prior ∈ domain.filter p := by
      rw [sub.eq_of_length e]
      exact List.mem_filter.mpr ⟨known,included⟩
    have := (List.mem_filter.mp hp).2
    simp [acyclic] at this
  omega

/- Recompose the address of an indexed field even when the field consumes
   an entire register. The result is expressed in bits from its bank base. -/
def address (fields width line : Nat) :=
  fields * (line / fields) * width + line % fields * width

theorem geometry (fields width line : Nat) :
    address fields width line = line * width := by
  unfold address
  rw [← Nat.add_mul, Nat.add_comm, Nat.mod_add_div]

theorem disjoint (fields width a b : Nat) (before : a < b) :
    address fields width a + width ≤ address fields width b := by
  rw [geometry, geometry, ← Nat.succ_mul]
  exact Nat.mul_le_mul_right _ before

theorem within (fields width line : Nat) (nonempty : 0 < fields) (bits : 0 < width) :
    line % fields * width < fields * width :=
  Nat.mul_lt_mul_of_pos_right (Nat.mod_lt line nonempty) bits

/- Configuration updates can change the selected edge bit only. -/
theorem preserve (previous mask : BitVec 32) (edge : Bool) :
    (if edge then previous ||| mask else previous &&& ~~~mask) &&& ~~~mask =
      previous &&& ~~~mask := by
  apply BitVec.eq_of_getLsbD_eq
  intro i hi
  cases edge <;> simp [hi] <;> cases previous[i] <;> cases mask[i] <;> rfl

end Observations
#print axioms Observations.ordered
#print axioms Observations.geometry
#print axioms Observations.disjoint
#print axioms Observations.within
#print axioms Observations.preserve
