import Std

namespace Execution

/- A grant may choose different stripe sizes at each step. The state
   transition may include rounding, overflow checks and refusals. -/
theorem partition {X S : Type} (update : S → X → S)
    (chunks : List (List X)) (initial : S) :
    chunks.foldl (fun s part => part.foldl update s) initial =
    chunks.flatten.foldl update initial := by
  induction chunks generalizing initial with
  | nil => rfl
  | cons head tail ih =>
    simp only [List.foldl_cons, List.flatten_cons, List.foldl_append]
    exact ih _

/- Index support is the precise equality premise. Nothing here equates
   two values because their physical locations or immediate outputs match. -/
theorem factor {Coordinate Value Observation : Type}
    (operand : Coordinate → Value) (observe : Value → Observation)
    (left right : Coordinate) (evidence : operand left = operand right) :
    observe (operand left) = observe (operand right) :=
  congrArg observe evidence

def cell (width worker coordinate : Nat) := worker * width + coordinate

theorem before (width a b i j : Nat) (next : a < b) (inside : i < width) :
    cell width a i < cell width b j := by
  have bound := Nat.mul_le_mul_right width next
  rw [Nat.succ_mul] at bound
  unfold cell
  omega

theorem exclusive (width a b i j : Nat)
    (left : i < width) (right : j < width) :
    cell width a i = cell width b j ↔ a = b ∧ i = j := by
  constructor
  · intro eq
    have ab : a = b := by
      rcases Nat.lt_trichotomy a b with lt | same | gt
      · exact False.elim ((Nat.ne_of_lt (before width a b i j lt left)) eq)
      · exact same
      · exact False.elim ((Nat.ne_of_lt (before width b a j i gt right)) eq.symm)
    subst b
    exact ⟨rfl, Nat.add_left_cancel eq⟩
  · rintro ⟨rfl,rfl⟩
    rfl

theorem within (width worker i workers : Nat)
    (active : worker < workers) (live : i < width) :
    cell width worker i < workers * width :=
  before width worker workers i 0 active live

theorem sufficient (rows lanes actual width worker i : Nat)
    (grant : actual ≤ rows) (active : worker < min actual lanes) (live : i < width) :
    cell width worker i < min lanes rows * width := by
  apply within width worker i _ _ live
  omega

/- Every smaller contiguous allocation omits the last coordinate of
   the last simultaneous worker. No nonempty grant is needed at width zero. -/
theorem tight (lanes width budget : Nat) (less : budget < lanes * width) :
    ∃ a < lanes, ∃ i < width, budget ≤ cell width a i := by
  cases lanes with
  | zero => simp at less
  | succ n =>
    rw [Nat.succ_mul] at less
    have positive : width > 0 := by
      apply Nat.pos_of_ne_zero
      intro h

      simp [h] at less
    refine ⟨n, Nat.lt_succ_self n, width-1, ?_, ?_⟩
    · omega
    · unfold cell
      omega

#print axioms partition
#print axioms factor
#print axioms before
#print axioms exclusive
#print axioms within
#print axioms sufficient
#print axioms tight

end Execution
