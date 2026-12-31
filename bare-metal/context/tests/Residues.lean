import Std

namespace Residues

/- Flatten a rectangular packet. Each tap visits one lane of the ordered
   partial result. Dividing out the lane and tap recovers the original
   gain index, including at boundaries between coefficient groups. -/
theorem address (gain t j taps lanes : Nat)
    (ht : t < taps) (hj : j < lanes) :
    let i := (gain * taps + t) * lanes + j
    i % lanes = j ∧ i / lanes / taps = gain := by
  have lo (a b c : Nat) (h : c < b) :
      (a * b + c) % b = c ∧ (a * b + c) / b = a := by
    have pos : 0 < b := Nat.zero_lt_of_lt h
    rw [Nat.mul_comm a b, Nat.mul_add_mod, Nat.mod_eq_of_lt h,
        Nat.mul_add_div pos, Nat.div_eq_of_lt h, Nat.add_zero]
    exact ⟨rfl, rfl⟩
  dsimp
  have h := lo (gain*taps+t) lanes j hj
  rw [h.2]
  exact ⟨h.1, (lo gain taps t ht).2⟩

theorem exclusive (a b i j lanes : Nat) (hi : i < lanes) (hj : j < lanes)
    (eq : a * lanes + i = b * lanes + j) : a = b ∧ i = j := by
  have same : i = j := by
    have h := congrArg (fun v => v % lanes) eq
    simpa [Nat.add_mod,Nat.mod_eq_of_lt hi,Nat.mod_eq_of_lt hj] using h
  subst j
  exact ⟨Nat.eq_of_mul_eq_mul_right (by omega : 0 < lanes) (Nat.add_right_cancel eq),rfl⟩

/- Every segment owns a multiplier. SIMD can add as many terms as its
   verified range permits, then widen and multiply each such subtotal. -/
def mac (acc gain : Int) (terms : List Int) := acc + terms.sum * gain

theorem split (acc gain : Int) (left right : List Int) :
    mac acc gain (left ++ right) = mac (mac acc gain left) gain right := by
  simp [mac,List.sum_append,Int.add_mul,Int.add_assoc]

theorem chunks (front : List (List Int)) (acc gain : Int) :
    front.foldl (fun x ys => mac x gain ys) acc = mac acc gain front.flatten := by
  induction front generalizing acc with
  | nil => simp [mac]
  | cons a rest ih => rw [List.foldl_cons, ih, List.flatten_cons, split]

theorem unsafeMerge (a b m n : Int) (hb : b ≠ 0) (distinct : m ≠ n) :
    (a + b) * m ≠ a*m + b*n := by
  rw [Int.add_mul]
  intro equality
  exact distinct (Int.eq_of_mul_eq_mul_left hb (Int.add_left_cancel equality))

/- Replacing an ordinal by its invariant view before evaluating the
   fold preserves every visit. No commutativity or associativity of the
   step is required. The consumer and its starting state remain free. -/
theorem specialize {State View : Type} (ordinals : List Nat)
    (view : Nat → View) (step : State → View → State) (init : State) :
    (ordinals.map view).foldl step init =
      ordinals.foldl (fun acc g => step acc (view g)) init := by
  induction ordinals generalizing init with
  | nil => rfl
  | cons g gs ih => simp only [List.map_cons, List.foldl_cons, ih]

/- An activation origin plus a segment-local offset is the flattened
   index derived from the specialized gain ordinal. -/
theorem origin (g segments s taps t lanes j : Nat) :
    g * (segments * taps * lanes) + ((s * taps + t) * lanes + j) =
      (((g * segments + s) * taps + t) * lanes + j) := by
  simp only [Nat.add_mul, Nat.mul_assoc, Nat.add_assoc]

end Residues
#print axioms Residues.address
#print axioms Residues.exclusive
#print axioms Residues.split
#print axioms Residues.chunks
#print axioms Residues.unsafeMerge
#print axioms Residues.specialize
#print axioms Residues.origin
