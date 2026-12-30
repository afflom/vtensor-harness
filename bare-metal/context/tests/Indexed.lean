import Std

namespace Indexed

/- A carry can feed a second reduction in the same traversal. The latter
   observes the newly computed value once, including on the last iteration.
   No reassociation or commutativity is needed. -/
def inclusive {A B : Type} (step : A → B → A) : A → List B → List A
  | _, [] => []
  | a, b :: bs => step a b :: inclusive step (step a b) bs

theorem ordered_pair {A B C : Type}
    (step : A → B → A) (consume : C → A → C)
    (xs : List B) (seed : A) (initial : C) :
    xs.foldl (fun s b =>
      let next := step s.1 b
      (next, consume s.2 next)) (seed, initial) =
    (xs.foldl step seed, (inclusive step seed xs).foldl consume initial) := by
  induction xs generalizing seed initial with
  | nil => rfl
  | cons b bs ih => exact ih (step seed b) (consume initial (step seed b))

/- The machine checks each intermediate for overflow. This establishes
   the mathematical result on the successful exact-integer domain. -/
theorem prefix_energy (xs : List Int) :
    (xs.foldl (fun s x =>
      let next := s.1 + x
      (next, s.2 + next * next)) ((0 : Int), (0 : Int))).2 =
    (inclusive (· + ·) 0 xs).foldl (fun e p => e + p * p) 0 := by
  exact congrArg Prod.snd
    (ordered_pair (· + ·) (fun e p => e + p * p) xs 0 (0 : Int))

/- Moving an invariant outside a traversal preserves the exact order of
   state updates when the value is total, depends only on a stable input,
   and the traversed consumer is pure. -/
theorem invariant {A B C D : Type} (derive : A → B) (update : B → C → D → C)
    (stable : A) (state : C) (xs : List D) :
    xs.foldl (fun s x => update (derive stable) s x) state =
    (let prepared := derive stable
     xs.foldl (update prepared) state) := by
  rfl

end Indexed

#print axioms Indexed.ordered_pair
#print axioms Indexed.prefix_energy
#print axioms Indexed.invariant
