import Families
namespace Magnitude

inductive Expr where
  | input (maximum : Nat)
  | product (a b : Expr)
  | reduce (length : Nat) (operand : Expr)

def capacity : Expr → Nat
  | .input maximum => maximum
  | .product a b => capacity a * capacity b
  | .reduce n a => n * capacity a

-- This is a relaxation: reads may vary independently, even at aliases.
def admits : Expr → Int → Prop
  | .input maximum, v => v.natAbs ≤ maximum
  | .product a b, v => ∃ x y, admits a x ∧ admits b y ∧ v = x * y
  | .reduce n a, v => ∃ xs : List Int, xs.length ≤ n ∧ (∀ x ∈ xs, admits a x) ∧ v = xs.sum

theorem sumBound (xs : List Int) (m : Nat) (ok : ∀ x ∈ xs, x.natAbs ≤ m) :
    (xs.map Int.natAbs).sum ≤ xs.length * m := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    have tail := ih (fun y hy => ok y (List.mem_cons_of_mem x hy))
    simp only [List.map_cons, List.sum_cons, List.length_cons, Nat.succ_mul]
    rw [Nat.add_comm _ m]
    exact Nat.add_le_add (ok x (by simp)) tail

theorem sound (e : Expr) (v : Int) (h : admits e v) : v.natAbs ≤ capacity e := by
  induction e generalizing v with
  | input m => exact h
  | product a b ia ib =>
    obtain ⟨x,y,ax,by',rfl⟩ := h
    rw [Int.natAbs_mul]
    exact Nat.mul_le_mul (ia x ax) (ib y by')
  | reduce n a ia =>
    obtain ⟨xs,hn,hx,rfl⟩ := h
    exact Nat.le_trans (Families.triangle xs)
      (Nat.le_trans (sumBound xs _ (fun x hx' => ia x (hx x hx')))
        (Nat.mul_le_mul_right _ hn))

theorem orderedPrefix (e : Expr) (n bits : Nat) (fits : capacity (.reduce n e) < 2 ^ (bits-1))
    (xs ys : List Int) (length : (xs ++ ys).length ≤ n)
    (valid : ∀ x ∈ xs ++ ys, admits e x) : xs.sum.natAbs < 2 ^ (bits-1) :=
  Families.signedPrefix _ _ fits xs ys
    (Nat.le_trans (sumBound _ _ (fun x hx => sound e x (valid x hx)))
      (Nat.mul_le_mul_right _ length))

#print axioms sound
#print axioms orderedPrefix
end Magnitude
