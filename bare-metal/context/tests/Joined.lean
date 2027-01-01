import Std

namespace Joined

/- The quotient plus a possible residue bit fits in the remaining
   extent, including at the machine maximum. No rounded-up numerator. -/
def step (n w : Nat) := n / w + if n % w = 0 then 0 else 1

theorem advance {i n w : Nat} (live : i < n) (width : 0 < w) :
    i < i + step (n-i) w ∧ i + step (n-i) w ≤ n := by
  have d := Nat.mod_add_div (n-i) w
  have le := Nat.mul_le_mul_right ((n-i)/w) width
  simp only [Nat.one_mul] at le
  have zero : 0 ≤ (n-i)/w := Nat.zero_le _
  unfold step
  split
  · have pos : (n-i)/w ≠ 0 := by
      intro eq
      rw [eq, Nat.mul_zero] at d
      omega
    omega
  · omega

/- A successful advance partitions the unresolved suffix exactly.
   The CAS linearization order need not equal completion order. -/
def owns (a b x : Nat) : Nat := if a ≤ x ∧ x < b then 1 else 0

theorem partition {i n w : Nat} (live : i < n) (width : 0 < w) (x : Nat) :
    owns i n x = owns i (i + step (n-i) w) x + owns (i + step (n-i) w) n x := by
  have := advance live width
  unfold owns
  split <;> split <;> split <;> omega

/- An operation may have arbitrary ordered effects on its local state.
   Resolving the same borrower once preserves the entire effect sequence. -/
theorem specialize {Operand Lane Interval State : Type}
    (bind : Operand → Lane → State → Interval → State)
    (op : Operand) (lane : Lane) (s : State) (xs : List Interval) :
    xs.foldl (fun state span => bind op lane state span) s =
      (let body := bind op lane; xs.foldl body s) := by rfl

#print axioms advance
#print axioms partition
#print axioms specialize
end Joined
