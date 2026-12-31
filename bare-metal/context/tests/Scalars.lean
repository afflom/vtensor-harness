import Std
namespace Scalars

/- Treat a rounded step and observation as arbitrary functions on bit patterns.
No reassociation, power expansion or real-number identity is needed. -/
def atStep {S : Type} (step : S → S) (seed : S) : Nat → S
  | 0 => seed
  | i+1 => atStep step (step seed) i

def materialize {S A : Type} (step : S → S) (observe : S → A)
    (seed : S) : Nat → List A
  | 0 => []
  | n+1 => observe seed :: materialize step observe (step seed) n

theorem shared {S A : Type} (step : S → S) (observe : S → A)
    (seed : S) (n j : Nat) (bound : j < n) :
    (materialize step observe seed n)[j]? = some (observe (atStep step seed j)) := by
  induction n generalizing seed j with
  | zero => omega
  | succ n ih =>
    cases j with
    | zero => rfl
    | succ j =>
      simp only [materialize, List.getElem?_cons_succ, atStep]
      exact ih _ _ (by omega)

/- Lanes at the same coordinate in different planes never alias. Lanes
at different coordinates never alias even between different planes. -/
theorem disjoint (n a b i j : Nat) (hi : i < n) (hj : j < n)
    (aliasing : a * n + i = b * n + j) : a = b ∧ i = j := by
  have separate : ∀ x y : Nat, x < y → x * n + n ≤ y * n := by
    intro x y lt
    rw [← Nat.succ_mul]
    exact Nat.mul_le_mul_right n lt
  have h : a = b := by
    rcases Nat.lt_trichotomy a b with less | same | more
    · have := separate a b less
      omega
    · exact same
    · have := separate b a more
      omega
  subst b
  exact ⟨rfl, Nat.add_left_cancel aliasing⟩

theorem prefixOnly (n plane lanes j width : Nat) (p : plane < lanes)
    (i : j < n) (fits : lanes * n ≤ width) :
    plane * n + j < lanes * n ∧ plane * n + j < width := by
  have bound := Nat.mul_le_mul_right n p
  rw [Nat.succ_mul] at bound
  omega

/- The current causal slice ends at the just-published key. A restored
position may have no current slice. In that case no local read is valid. -/
theorem anchor (first length group : Nat) (positive : 0 < group)
    (valid : group ≤ first + length) :
    (group ≤ length ↔ first ≤ first + length - group) ∧
    (group ≤ length → length - group < length ∧
      first + (length - group) = first + length - group) := by
  omega

/- Replace ordered evaluation through append-only slots by a named edge.
The interpreter may refuse. Every value in the prior environment keeps
its index. This lemma can be applied at each node, including roundings. -/
theorem substitute {A B : Type} (env : List A) (eval : A → A → Option A)
    (observe : List A → Option B) (i j : Nat) (hi : i < env.length)
    (hj : j < env.length) :
    (do
      let x ← env[i]?
      let y ← env[j]?
      let z ← eval x y
      observe (env ++ [z])) =
    (eval env[i] env[j]).bind (fun z => observe (env ++ [z])) := by
  rw [List.getElem?_eq_getElem hi, List.getElem?_eq_getElem hj]
  rfl
end Scalars

#print axioms Scalars.shared
#print axioms Scalars.disjoint
#print axioms Scalars.prefixOnly
#print axioms Scalars.anchor
#print axioms Scalars.substitute
