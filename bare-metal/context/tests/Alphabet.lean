import Std

namespace Alphabet

/- An immutable entry stores exactly its lanes. Alignment applies once
   to the origin. No padding or per-code rounding can change the stride. -/
theorem aligned (base width i : Nat) (h : width ∣ base) :
    width ∣ base + i * width :=
  Nat.dvd_add h (Nat.dvd_mul_left width i)

theorem within (i count width j : Nat) (hi : i < count) (hj : j < width) :
    i * width + j < count * width := by
  have h := Nat.mul_le_mul_right width (show i+1 ≤ count by omega)
  rw [Nat.add_mul,Nat.one_mul] at h
  omega

/- A little-endian word observation at a single entry, indexed with
   a bounded lane, observes precisely that byte of the flat projection. -/
def word {A : Type} (source : Nat → A) (width i : Nat) (j : Fin width) :=
  source (i * width + j.val)

theorem inverse {A : Type} (source : Nat → A) (width k : Nat) (h : 0 < width) :
    word source width (k / width) ⟨k % width, Nat.mod_lt _ h⟩ = source k := by
  simp only [word, Nat.mul_comm (k / width), Nat.div_add_mod]

/- Sign actions operate on byte lanes, with no carry between neighboring
   lanes. This holds even at the negative endpoint of the byte domain. -/
theorem orient (x : BitVec 8) (negative : Bool) :
    let mask : BitVec 8 := if negative then 255 else 0
    (x ^^^ mask) - mask = if negative then -x else x := by
  cases negative
  · change (x ^^^ 0#8) - 0#8 = x
    rw [BitVec.xor_zero, BitVec.sub_zero]
  · change (x ^^^ BitVec.allOnes 8) - BitVec.allOnes 8 = -x
    rw [BitVec.xor_allOnes, BitVec.sub_eq_add_neg, BitVec.neg_eq_not_add x]
    rfl

/- Magnitude and mask entries need not have the same width or origin.
   Equality is lane-wise before applying the consumer's ordered updates. -/
theorem compose {S A B : Type} (w m : Nat) (hw : 0 < w) (hm : 0 < m)
    (values : Nat → A) (masks : Nat → B)
    (consume : S → A → B → S) (steps : List (Nat × Nat)) (initial : S) :
    steps.foldl (fun state p => consume state
      (word values w (p.1 / w) ⟨p.1 % w, Nat.mod_lt _ hw⟩)
      (word masks m (p.2 / m) ⟨p.2 % m, Nat.mod_lt _ hm⟩)) initial =
    steps.foldl (fun state p => consume state (values p.1) (masks p.2)) initial := by
  induction steps generalizing initial with
  | nil => rfl
  | cons p ps ih =>
    rw [List.foldl_cons, List.foldl_cons, ih, inverse values w p.1 hw, inverse masks m p.2 hm]

end Alphabet
#print axioms Alphabet.aligned
#print axioms Alphabet.within
#print axioms Alphabet.inverse
#print axioms Alphabet.orient
#print axioms Alphabet.compose
