import Std

namespace Streams

/- Simultaneous streaming visits rows in causal order. Each head has
private state and may read a common immutable row. The step includes
all intermediate rounding, without any assumption of associativity. -/
theorem interchange {Head Row State : Type} (rows : List Row)
    (initial : Head → State) (step : Head → State → Row → State) (h : Head) :
    rows.foldl (fun state row i => step i (state i) row) initial h =
      rows.foldl (step h) (initial h) := by
  induction rows generalizing initial with
  | nil => rfl
  | cons _ _ ih =>
    simp only [List.foldl_cons]
    apply ih

/- Streaming into an exclusive extent preserves the exact order of an
independently materialized encoding, including the preceding history. -/
theorem append {A B : Type} (encode : A → B) (history : List B) (key value : List A) :
    (key ++ value).foldl (fun out x => out ++ [encode x]) history =
      history ++ (key.map encode ++ value.map encode) := by
  have aux : ∀ (xs : List A) (ys : List B),
      xs.foldl (fun out x => out ++ [encode x]) ys = ys ++ xs.map encode := by
    intro xs
    induction xs with
    | nil => simp
    | cons _ _ ih =>
      intro ys
      simp only [List.foldl_cons, ih, List.append_assoc, List.map_cons, List.cons_append,
        List.nil_append]
  rw [aux, List.map_append]

/- Disjoint packed projection views. Offsets are bounded by the full
extent, for an arbitrary number of head records and ports. -/
theorem view (heads ports width h p j : Nat) (hh : h < heads)
    (hp : p < ports) (hj : j < width) :
    (h * ports + p) * width + j < heads * ports * width := by
  have stop := Nat.mul_le_mul_right ports (show h + 1 ≤ heads from hh)
  rw [Nat.add_mul, Nat.one_mul] at stop
  have last := Nat.mul_le_mul_right width (show h * ports + p + 1 ≤ heads * ports by omega)
  rw [Nat.add_mul, Nat.one_mul] at last
  omega

theorem group (heads groups h : Nat) (valid : h < heads) (live : 0 < groups) :
    h * groups / heads < groups := by
  rw [Nat.div_lt_iff_lt_mul (show 0 < heads by omega), Nat.mul_comm groups heads]
  exact Nat.mul_lt_mul_of_pos_right valid live

/- Direct inverse of the monotone quotient relation, intersected with
the requested interval. No enumeration of earlier positions is needed. -/
theorem suffix (first len skip period budget i : Nat) (positive : 0 < period)
    (visible : i < len) :
    (min len (max skip (((budget / period + 1) * period - 1) - first)) ≤ i ↔
      skip ≤ i ∧ budget / period < (first + i + 1) / period) := by
  change _ ↔ skip ≤ i ∧ budget / period + 1 ≤ (first + i + 1) / period
  rw [Nat.le_div_iff_mul_le positive]
  omega

end Streams
#print axioms Streams.interchange
#print axioms Streams.append
#print axioms Streams.view
#print axioms Streams.group
#print axioms Streams.suffix
