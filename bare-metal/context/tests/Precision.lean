import Std

namespace Precision

/- Bound every intermediate sum over disjoint contributions. The order
   and signs can be arbitrary, including full negative byte magnitudes. -/
theorem subtotal (xs : List Int) (m : Nat) (bounded : ∀ x ∈ xs, x.natAbs ≤ m) :
    xs.sum.natAbs ≤ xs.length * m := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    rw [List.sum_cons, List.length_cons, Nat.succ_mul, Nat.add_comm]
    exact Nat.le_trans (Int.natAbs_add_le x xs.sum)
      (Nat.add_le_add (bounded x (by simp)) (ih (fun y hy => bounded y (by simp [hy]))))

theorem scale (x y : Int) (a b : Nat) (hx : x.natAbs ≤ a) (hy : y.natAbs ≤ b) :
    (x * y).natAbs ≤ a * b := by
  rw [Int.natAbs_mul]
  exact Nat.mul_le_mul hx hy

/- Maximum complete instruction count representable at the subtotal width.
   Short final segments are covered by the same inequality. -/
theorem segment (limit product width count : Nat) (hp : 0 < product) (hw : 0 < width) :
    count ≤ limit / product / width ↔ count * width * product ≤ limit := by
  rw [Nat.le_div_iff_mul_le hw, Nat.le_div_iff_mul_le hp]

theorem join (front rest : List Int) (gain : Int) :
    (front ++ rest).sum * gain = front.sum * gain + rest.sum * gain := by
  rw [List.sum_append, Int.add_mul]

end Precision

#print axioms Precision.subtotal
#print axioms Precision.scale
#print axioms Precision.segment
#print axioms Precision.join
