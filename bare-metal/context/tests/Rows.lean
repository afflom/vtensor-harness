import Std

namespace Rows

/- Traversing an encoded row once across independent activations preserves
   each consumer's exact sequence of updates. Neither associativity nor an
   exact-real interpretation of floating-point arithmetic is required. -/
theorem transpose {I B A S : Type} (prepare : B → A)
    (step : I → S → A → S) (xs : List B) (initial : I → S) (i : I) :
    (xs.foldl (fun states raw =>
       let coefficient := prepare raw
       fun j => step j (states j) coefficient) initial) i =
    xs.foldl (fun state raw => step i state (prepare raw)) (initial i) := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih => exact ih (fun j => step j (initial j) (prepare b))

/- A scalar stream can be consumed directly. This equivalence also applies
   to representations whose observed value is an ordered tuple of integer
   contributions. The compared prefix may have an arbitrary prior state. -/
theorem stream {B A S : Type} (observe : B → A) (step : S → A → S)
    (xs : List B) (initial : S) :
    xs.foldl (fun state unit => step state (observe unit)) initial =
    (xs.map observe).foldl step initial := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih => exact ih (step initial (observe b))

/- Cutting the stream into physical segments never licenses an intermediate
   finalization. The continuation consumes the full state of the prefix. -/
theorem segmented {B S Y : Type} (step : S → B → S) (finish : S → Y)
    (xs ys : List B) (initial : S) :
    finish ((xs ++ ys).foldl step initial) =
    finish (ys.foldl step (xs.foldl step initial)) := by
  rw [List.foldl_append]

/- A signature that omits some state may change the meaning of the next
   operation. Replacing a representation requires pointwise equality of
   the induced state transition on the full admitted domain. -/
theorem equivalent {B A C S : Type} (left : B → A) (right : B → C)
    (step : S → A → S) (other : S → C → S)
    (agree : ∀ s b, step s (left b) = other s (right b))
    (xs : List B) (initial : S) :
    (xs.map left).foldl step initial = (xs.map right).foldl other initial := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih =>
    simp only [List.map_cons, List.foldl_cons]
    rw [agree]
    exact ih _

/- Scratch elimination. R may be a private register tuple, an array or
   any other backing. Every coordinate must agree at every step, even
   when the representation changes. No condition on the finalizer. -/
theorem allocation {I R B A S Y : Type} (prepare : B → A)
    (step : I → S → A → S) (read : R → I → S) (advance : R → B → R)
    (realizes : ∀ r b i, read (advance r b) i = step i (read r i) (prepare b))
    (finish : S → Y) (xs : List B) (initial : R) (i : I) :
    finish (read (xs.foldl advance initial) i) =
    finish (xs.foldl (fun s raw => step i s (prepare raw)) (read initial i)) := by
  induction xs generalizing initial with
  | nil => rfl
  | cons b bs ih =>
    simp only [List.foldl_cons]
    rw [ih, realizes]

/- Worker slices use the same coordinate irrespective of which other
   consumers run. Adjacent nonempty grants share no mutable state. -/
theorem disjoint (a b width i j : Nat) (lt : a < b) (inside : i < width) :
    a * width + i < b * width + j := by
  have h : (a + 1) * width ≤ b * width := Nat.mul_le_mul_right width lt
  rw [Nat.add_mul, Nat.one_mul] at h
  omega

/- A use stream may interleave arbitrary guarded computations and
   immutable operands. Agreement is required at every admitted address,
   including aliases. No hypothesis on order, reachability or effects of
   the dynamic steps, which still receive the actual evolving state. -/
theorem activation {I D S A : Type}
    (linked : I → A) (observe : S → I → A)
    (stable : ∀ s i, linked i = observe s i)
    (consume : S → A → S) (dynamic : S → D → S)
    (uses : List (Sum I D)) (initial : S) :
    uses.foldl (fun s use => Sum.elim (fun i => consume s (linked i)) (dynamic s) use) initial =
    uses.foldl (fun s use => Sum.elim (fun i => consume s (observe s i)) (dynamic s) use) initial := by
  induction uses generalizing initial with
  | nil => rfl
  | cons use rest ih =>
    simp only [List.foldl_cons]
    rw [ih]
    cases use with
    | inl i => simp [stable initial i]
    | inr d => rfl

/- Earliest release in a monotone producer stream. A time admits this
   entire prefix iff it admits every producer and the preceding carry. -/
theorem release (producers : List Nat) (prior time : Nat) :
    producers.foldl max prior ≤ time ↔
    prior ≤ time ∧ ∀ p ∈ producers, p ≤ time := by
  induction producers generalizing prior with
  | nil => simp
  | cons p ps ih =>
    simp only [List.foldl_cons, ih, Nat.max_le, List.mem_cons]
    constructor
    · rintro ⟨⟨hp, hx⟩, hs⟩
      refine ⟨hp, ?_⟩
      intro x h
      rcases h with h | h
      · exact h.symm ▸ hx
      · exact hs x h
    · rintro ⟨hp, hs⟩
      exact ⟨⟨hp, hs p (.inl rfl)⟩, fun x h => hs x (.inr h)⟩

/- One leader followed by previously arrived terms has one release
   coordinate. Subsequent leaders cannot release earlier. -/
theorem runRelease (leader : Nat) (waiting : List Nat)
    (early : ∀ p ∈ waiting, p < leader) :
    waiting.foldl max leader = leader := by
  have h := release waiting leader leader
  have k := release waiting leader (waiting.foldl max leader)
  exact Nat.le_antisymm (h.mpr ⟨Nat.le_refl _, fun p hp => Nat.le_of_lt (early p hp)⟩)
    (k.mp (Nat.le_refl _)).1

/- Consume a sequence of released runs, then the final term. Even the
   first update is evaluated with the seed. No associativity assumption. -/
theorem ordered {B S : Type} (step : S → B → S)
    (runs : List (List B)) (seed : S) (last : B) :
    step (runs.foldl (fun carry run => run.foldl step carry) seed) last =
      (runs.flatten ++ [last]).foldl step seed := by
  induction runs generalizing seed with
  | nil => rfl
  | cons run rest ih =>
    simp only [List.foldl_cons, List.flatten_cons, List.append_assoc]
    rw [List.foldl_append]
    exact ih _

/- Relate the physical run cut to the mathematical prefix join at
   every rank, including the cut's successor in an arbitrary suffix. -/
def times (prior : Nat) : List Nat → List Nat
  | [] => []
  | x :: xs => max prior x :: times (max prior x) xs

theorem runCut (leader : Nat) (tail : List Nat) :
    let early := fun p => decide (max leader p = leader)
    times leader tail =
      List.replicate (tail.takeWhile early).length leader ++
      times leader (tail.dropWhile early) := by
  induction tail with
  | nil => rfl
  | cons x xs ih =>
    by_cases h : max leader x = leader
    · simp [times, List.takeWhile, List.dropWhile, h, List.replicate_succ, ih]
    · simp [List.takeWhile, List.dropWhile, h]

theorem runBoundary (leader next : Nat) (xs suffix : List Nat)
    (cut : xs.dropWhile (fun p => decide (max leader p = leader)) = next :: suffix) :
    leader < next := by
  induction xs with
  | nil => simp at cut
  | cons x xs ih =>
    by_cases h : max leader x = leader
    · exact ih (by simpa [List.dropWhile, h] using cut)
    · simp [List.dropWhile, h] at cut
      omega

/- A fixed group gain is independent of the lane. SIMD may partition
   the integer terms and delay the horizontal sum across groups.
   Bounds for every subtotal are checked separately during admission. -/
theorem gain (m : Int) (xs : List Int) :
    m * xs.sum = (xs.map (fun x => m * x)).sum := by
  induction xs with
  | nil => simp
  | cons x xs ih => simp only [List.sum_cons, Int.mul_add, ih, List.map_cons]

theorem horizontal {A : Type} (lane : A → Int × Int) (gainAt : A → Int)
    (xs : List A) (s t : Int) :
    let acc := xs.foldl (fun p x =>
      (p.1 + gainAt x * (lane x).1, p.2 + gainAt x * (lane x).2)) (s,t)
    acc.1 + acc.2 = xs.foldl (fun a x =>
      a + gainAt x * ((lane x).1 + (lane x).2)) (s+t) := by
  induction xs generalizing s t with
  | nil => rfl
  | cons x xs ih =>
    simp only [List.foldl_cons, Int.mul_add]
    rw [ih]
    simp only [Int.mul_add]
    congr 1
    omega

end Rows
#print axioms Rows.gain
#print axioms Rows.horizontal
#print axioms Rows.transpose
#print axioms Rows.stream
#print axioms Rows.segmented
#print axioms Rows.equivalent
#print axioms Rows.allocation
#print axioms Rows.disjoint
#print axioms Rows.activation
#print axioms Rows.release
#print axioms Rows.runRelease
#print axioms Rows.ordered
#print axioms Rows.runCut
#print axioms Rows.runBoundary
namespace Rows

/- Reads may end inside an extent, but cannot include a gap. A subset of
   k disjoint maximal extents cannot cover more than the largest k.
   This bounds every partial and split-read plan as well. -/
theorem headCoverage (a : Nat) (xs : List Nat)
    (sorted : (a :: xs).Pairwise (· ≥ ·)) (k : Nat) :
    (xs.take k).sum ≤ ((a :: xs).take k).sum := by
  induction k generalizing a xs with
  | zero => simp
  | succ k ih =>
    cases xs with
    | nil => simp
    | cons b bs =>
      have h := List.pairwise_cons.mp sorted
      have step := ih b bs h.2
      have ge : b ≤ a := h.1 b (by simp)
      simp only [List.take_succ_cons, List.sum_cons]
      exact Nat.add_le_add ge step

theorem maxCoverage {chosen available : List Nat}
    (included : chosen.Sublist available)
    (sorted : available.Pairwise (· ≥ ·)) :
    chosen.sum ≤ (available.take chosen.length).sum := by
  induction included with
  | slnil => exact Nat.le_refl _
  | @cons xs ys a _ ih =>
    exact Nat.le_trans (ih (List.pairwise_cons.mp sorted).2) (headCoverage a ys sorted _)
  | cons_cons a _ ih =>
    simp only [List.length_cons, List.take_succ_cons, List.sum_cons]
    exact Nat.add_le_add_left (ih (List.pairwise_cons.mp sorted).2) _

theorem necessaryReads {selected runs : List Nat} {demand : Nat}
    (included : selected.Sublist runs)
    (sorted : runs.Pairwise (· ≥ ·))
    (covers : demand ≤ selected.sum) :
    demand ≤ (runs.take selected.length).sum :=
  Nat.le_trans covers (maxCoverage included sorted)

/- No rounding is needed when both plans have the same positive rate
   denominator. The direction also holds for equal-cost plans. -/
theorem priceOrder (left right denom : Nat) (positive : 0 < denom) :
    denom * left ≤ denom * right ↔ left ≤ right :=
  ⟨fun h => Nat.le_of_mul_le_mul_left h positive, Nat.mul_le_mul_left denom⟩

end Rows
#print axioms Rows.headCoverage
#print axioms Rows.maxCoverage
#print axioms Rows.necessaryReads
#print axioms Rows.priceOrder
