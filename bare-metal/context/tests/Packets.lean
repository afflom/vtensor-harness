import Std
namespace Packets

/- Precondition for removing a serialized intermediate. The read must
   invert the write at every accepted value. Refusal is observable. -/
theorem direct {X V B : Type} (eval : X → Option V)
    (write : V → B) (read : B → V) (inverse : ∀ v, read (write v) = v)
    (input : X) :
    ((eval input).map write).map read = eval input := by
  cases eval input with
  | none => rfl
  | some v => simp [inverse]

/- The magnitude comparison has to be strict. Lanes of equal magnitude
   and opposite signs may change the scale of a whole packet. -/
def keep {A : Type} (magnitude : A → Nat) (x y : A) : A :=
  if magnitude x < magnitude y then y else x

theorem stable {A : Type} (magnitude : A → Nat) (x : A) (tail : List A)
    (bound : ∀ y ∈ tail, magnitude y ≤ magnitude x) :
    tail.foldl (keep magnitude) x = x := by
  induction tail with
  | nil => rfl
  | cons y ys ih =>
    have h : ¬magnitude x < magnitude y :=
      Nat.not_lt.mpr (bound y (by simp))
    have eq : keep magnitude x y = x := if_neg h
    rw [List.foldl_cons, eq]
    exact ih (fun z hz => bound z (by simp [hz]))

theorem firstExtreme {A : Type} (magnitude : A → Nat) (seed x : A)
    (before suffix : List A)
    (greater : magnitude (before.foldl (keep magnitude) seed) < magnitude x)
    (bound : ∀ y ∈ suffix, magnitude y ≤ magnitude x) :
    (before ++ x :: suffix).foldl (keep magnitude) seed = x := by
  rw [List.foldl_append, List.foldl_cons]
  have eq : keep magnitude (before.foldl (keep magnitude) seed) x = x := if_pos greater
  rw [eq]
  exact stable magnitude x suffix bound

/- Width, code range and accumulator range are independent parameters.
   Apply this to any prefix of a group to bound intermediate sums. -/
theorem subtotal (xs : List Int) (limit : Nat)
    (lanes : ∀ x ∈ xs, x.natAbs ≤ limit) :
    xs.sum.natAbs ≤ xs.length * limit := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    have hx := lanes x (by simp)
    have tail := ih (fun y hy => lanes y (by simp [hy]))
    rw [List.sum_cons, List.length_cons, Nat.succ_mul, Nat.add_comm]
    exact Nat.le_trans (Int.natAbs_add_le _ _) (Nat.add_le_add hx tail)

theorem fits (xs : List Int) (width limit capacity : Nat)
    (lanes : ∀ x ∈ xs, x.natAbs ≤ limit)
    (extent : xs.length ≤ width) (grant : width * limit ≤ capacity) :
    xs.sum.natAbs ≤ capacity :=
  Nat.le_trans (subtotal xs limit lanes)
    (Nat.le_trans (Nat.mul_le_mul_right limit extent) grant)
end Packets
#print axioms Packets.direct
#print axioms Packets.stable
#print axioms Packets.firstExtreme
#print axioms Packets.subtotal
#print axioms Packets.fits
