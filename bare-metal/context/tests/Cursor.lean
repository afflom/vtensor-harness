import Demand

namespace Cursor

/- Only verified pure reductions over one ordered input may share a cursor.
   A carry can itself be a product. None denotes a rejected calculation. -/
def run {S X : Type} (step : S → X → Option S) : S → List X → Option S
  | s, [] => some s
  | s, x :: xs => (step s x).bind (fun t => run step t xs)

def pair {A B : Type} (a : Option A) (b : Option B) : Option (A × B) :=
  a.bind (fun u => b.map (fun v => (u,v)))

def both {A B X : Type} (f : A → X → Option A) (g : B → X → Option B)
    (s : A × B) (x : X) := pair (f s.1 x) (g s.2 x)

theorem split {S X : Type} (step : S → X → Option S) (s : S) (xs ys : List X) :
    run step s (xs ++ ys) = (run step s xs).bind (fun t => run step t ys) := by
  induction xs generalizing s with
  | nil => rfl
  | cons x xs ih =>
    simp only [List.cons_append, run]
    cases step s x with
    | none => rfl
    | some v => exact ih v

theorem fusion {A B X : Type} (f : A → X → Option A) (g : B → X → Option B)
    (a : A) (b : B) (xs : List X) :
    run (both f g) (a,b) xs = pair (run f a xs) (run g b xs) := by
  induction xs generalizing a b with
  | nil => rfl
  | cons x xs ih =>
    simp only [run, both, pair]
    cases f a x with
    | none => rfl
    | some u =>
      cases g b x with
      | none =>
        cases run f u xs <;> simp
      | some v => exact ih u v

theorem no_partial {A B X : Type} (f : A → X → Option A) (g : B → X → Option B)
    (a : A) (b : B) (xs : List X) (bad : run f a xs = none ∨ run g b xs = none) :
    run (both f g) (a,b) xs = none := by
  rw [fusion]
  rcases bad with h|h
  · rw [h]; rfl
  · rw [h]; cases run f a xs <;> rfl

/- The continuation uses the same admitted step, including its fixed domain
   and authority. Every suffix sees only the carried state or failure. -/
theorem successor {S X : Type} (step : S → X → Option S) (s : S)
    (xs ys : List X) (equal : run step s xs = run step s ys) (suffix : List X) :
    run step s (xs ++ suffix) = run step s (ys ++ suffix) := by
  rw [split, split, equal]

/- A complete realization with b physical bits must distinguish every pair
   for which an admissible future can expose a difference. No enumeration
   of histories, physical states, or future requests occurs in the runtime. -/
theorem capacity {H A Y : Type} (bits : Nat) (observe : H → A → Y)
    (encode : H → Fin (2 ^ bits)) (resume : Fin (2 ^ bits) → A → Y)
    (exactResume : ∀ h a, resume (encode h) a = observe h a)
    (histories : List H)
    (separated : histories.Pairwise (fun x y => ∃ a, observe x a ≠ observe y a)) :
    histories.length ≤ 2 ^ bits := by
  have distinct : (histories.map encode).Nodup := by
    apply List.pairwise_map.mpr
    apply separated.imp
    rintro x y ⟨a,h⟩ same
    apply h
    rw [← exactResume, ← exactResume, same]
  have bound := Prism.lower_bound _ (List.finRange (2 ^ bits)) distinct
    (fun k _ => List.mem_finRange k)
  simpa using bound

end Cursor

#print axioms Cursor.split
#print axioms Cursor.fusion
#print axioms Cursor.no_partial
#print axioms Cursor.successor
#print axioms Cursor.capacity
