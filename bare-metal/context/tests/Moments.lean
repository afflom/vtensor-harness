import Std

namespace Moments

def squares (xs : List Int) := (xs.map (fun x => x*x)).sum

def distances (x : Int) (xs : List Int) := (xs.map (fun y => (x-y)*(x-y))).sum

def pairs : List Int → Int
  | [] => 0
  | x::xs => distances x xs + pairs xs

theorem row (x : Int) (xs : List Int) :
    distances x xs = (xs.length : Int)*x*x - 2*x*xs.sum + squares xs := by
  induction xs with
  | nil => simp [distances, squares]
  | cons y ys ih =>
    have step : distances x (y::ys) = (x-y)*(x-y) + distances x ys := rfl
    have inc : squares (y::ys) = y*y + squares ys := rfl
    rw [step, inc, ih, List.length_cons, List.sum_cons, Int.natCast_succ]
    grind

theorem observation (xs : List Int) :
    pairs xs = (xs.length : Int)*squares xs - xs.sum*xs.sum := by
  induction xs with
  | nil => simp [pairs]
  | cons x xs ih =>
    have inc : squares (x::xs) = x*x + squares xs := rfl
    rw [pairs, row, inc, ih, List.length_cons, List.sum_cons, Int.natCast_succ]
    grind

end Moments
#print axioms Moments.row
#print axioms Moments.observation
