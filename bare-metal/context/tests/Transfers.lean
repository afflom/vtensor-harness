import Std

namespace Transfers

-- The overlap predicate in transfer_law.forget is complete even for
-- addresses that cross the origin of a modular address space.
theorem overlap (a b n m modulus i j : Int)
    (hi : 0 ≤ i ∧ i < n) (hj : 0 ≤ j ∧ j < m)
    (hn : n ≤ modulus) (hm : m ≤ modulus)
    (hit : (a+i) % modulus = (b+j) % modulus) :
    (a-b) % modulus < m ∨ (b-a) % modulus < n := by
  by_cases h : i ≤ j
  · left
    rw [show a-b = (a+i)-(b+i) by omega, Int.sub_emod, hit,
        ← Int.sub_emod, show b+j-(b+i) = j-i by omega,
        Int.emod_eq_of_lt (by omega) (by omega)]
    omega
  · right
    rw [show b-a = (b+j)-(a+j) by omega, Int.sub_emod, ← hit,
        ← Int.sub_emod, show a+i-(a+j) = i-j by omega,
        Int.emod_eq_of_lt (by omega) (by omega)]
    omega

variable {Node Fact State : Type}

-- An arbitrary execution may take either arm of each branch and revisit
-- earlier instructions. Its length need not be known at analysis time.
inductive Visit (start : Node) (initial : State)
    (step : Node → State → Node → State → Prop) : Node → State → Prop where
  | entry : Visit start initial step start initial
  | next {p s q t} : Visit start initial step p s → step p s q t → Visit start initial step q t

-- Backward closure is necessary only on facts demanded by a consumer.
-- The edge premise quantifies over every predecessor, including back edges.
theorem projected (facts : Node → Fact → Prop) (holds : Fact → State → Prop)
    (start : Node) (initial : State) (step : Node → State → Node → State → Prop)
    (seed : ∀ f, facts start f → holds f initial)
    (edge : ∀ p s q t, step p s q t → (∀ f, facts p f → holds f s) →
      ∀ f, facts q f → holds f t)
    {q t} (visit : Visit start initial step q t) : ∀ f, facts q f → holds f t := by
  induction visit with
  | entry => exact seed
  | next _ h ih => exact edge _ _ _ _ h ih

#print axioms overlap
#print axioms projected
end Transfers
