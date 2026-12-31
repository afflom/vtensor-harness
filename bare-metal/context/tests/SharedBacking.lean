import Std

namespace SharedBacking

-- A class consists of one backing and the charges of its live observations.
def rent (backing : Nat) (outputs : List Nat) : Nat :=
  outputs.sum + if outputs.isEmpty then 0 else backing

def marginal (backing output : Nat) (others : List Nat) : Nat :=
  output + if others.isEmpty then backing else 0

theorem once (backing output : Nat) (others : List Nat) :
    rent backing (output :: others) =
    marginal backing output others + rent backing others := by
  cases others <;> simp [rent, marginal] <;> omega

theorem extension (backing output : Nat) (others : List Nat) :
    rent backing (output :: others) - rent backing others =
    marginal backing output others := by
  rw [once]
  omega

theorem withdrawal (backing output : Nat) (others : List Nat) :
    rent backing (output :: others) - marginal backing output others =
    rent backing others := by
  rw [once]
  omega

-- Subtraction is truncated, as in the target budget. An output descriptor
-- has positive extent even when the payload has no elements.
theorem noOverdraft (live budget output extra : Nat) (positive : 0 < output) :
    (output ≤ budget - live ∧ extra ≤ budget - live - output) ↔
      live + output + extra ≤ budget := by
  omega

-- The queue order need not be optimal. For any order, use the exact
-- marginal on removal, never the share used to rank a candidate.
def victims (capacity : Nat) : List Nat → Nat
  | [] => 0
  | x :: xs => if x + xs.sum ≤ capacity then 0 else 1 + victims capacity xs

theorem sufficient (capacity : Nat) (xs : List Nat) :
    (xs.drop (victims capacity xs)).sum ≤ capacity := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    rw [victims]
    split
    · simpa using ‹x + xs.sum ≤ capacity›
    · rw [Nat.add_comm 1]
      exact ih

theorem minimal (capacity : Nat) (xs : List Nat) (n : Nat)
    (fits : (xs.drop n).sum ≤ capacity) : victims capacity xs ≤ n := by
  induction xs generalizing n with
  | nil => simp [victims]
  | cons x xs ih =>
    rw [victims]
    split
    · omega
    · cases n with
      | zero => simp at fits; omega
      | succ n =>
        have lower := ih n fits
        omega

theorem exhausted (capacity : Nat) (xs : List Nat) :
    victims capacity xs ≤ xs.length := by
  apply minimal
  simp

theorem noZeroRent (step last output share : Nat) (prior : last ≤ step)
    (positive : 0 < output) :
    0 < (output + share) * ((step + 1) - last) :=
  Nat.mul_pos (by omega) (by omega)

#print axioms once
#print axioms extension
#print axioms withdrawal
#print axioms noOverdraft
#print axioms sufficient
#print axioms minimal
#print axioms exhausted
#print axioms noZeroRent
-- Interleavings of arbitrary owners. A withdrawn result releases its
-- backing iff no later element of the queue references that owner.
variable {Owner : Type} [DecidableEq Owner]

def releaseTrace (backing : Owner → Nat) : List (Owner × Nat) → List Nat
  | [] => []
  | (owner, payload) :: rest =>
    (payload + if owner ∈ rest.map Prod.fst then 0 else backing owner) ::
      releaseTrace backing rest

theorem orderIndependent (backing : Owner → Nat) {xs ys : List (Owner × Nat)}
    (permutation : xs.Perm ys) :
    (releaseTrace backing xs).sum = (releaseTrace backing ys).sum := by
  induction permutation with
  | nil => rfl
  | cons x _ ih =>
    obtain ⟨owner, payload⟩ := x
    simp only [releaseTrace, List.sum_cons, ih]
    rename_i left right h
    simp only [(h.map Prod.fst).mem_iff]
  | swap x y tail =>
    obtain ⟨a, p⟩ := x
    obtain ⟨b, q⟩ := y
    simp only [releaseTrace, List.sum_cons, List.map_cons, List.mem_cons]
    by_cases same : a = b
    · subst b
      simp
      omega
    · have rev : ¬ b = a := Ne.symm same
      simp only [or_iff_right rev, or_iff_right same]
      omega
  | trans _ _ ih jk => exact ih.trans jk

theorem suffix (backing : Owner → Nat) (xs : List (Owner × Nat)) (n : Nat) :
    (releaseTrace backing xs).drop n = releaseTrace backing (xs.drop n) := by
  induction xs generalizing n with
  | nil => simp [releaseTrace]
  | cons x xs ih =>
    cases n with
    | zero => rfl
    | succ n =>
      obtain ⟨owner, payload⟩ := x
      exact ih n

theorem ledger (backing : Owner → Nat) (xs : List (Owner × Nat)) (capacity : Nat) :
    let n := victims capacity (releaseTrace backing xs)
    (releaseTrace backing (xs.drop n)).sum ≤ capacity ∧
      ∀ k < n, capacity < (releaseTrace backing (xs.drop k)).sum := by
  dsimp only
  constructor
  · rw [← suffix]
    apply sufficient
  · intro k hk
    rw [← suffix]
    exact Nat.lt_of_not_ge fun fits => (Nat.not_le_of_lt hk) (minimal _ _ _ fits)

#print axioms orderIndependent
#print axioms suffix
#print axioms ledger

-- Cost ordering is local to a single snapshot. No integer division of
-- shared charges, fixed-point conversion or future-use prediction enters
-- the comparison. Swap the two rows to obtain the other cross product.
theorem cross (ticks uses count otherBytes otherCount otherBacking otherAge : Nat) :
    ticks * uses * count * ((otherBytes * otherCount + otherBacking) * otherAge) =
    (ticks * uses) * (otherBytes * otherCount + otherBacking) * (count * otherAge) := by
  simp only [Nat.mul_left_comm, Nat.mul_assoc, Nat.mul_comm]

-- Each carrying multiply returns its remainder and quotient. Compose
-- three such operations into one exact product, for any radix.
theorem carry (base a b c lo hi carryOut x y z : Nat)
    (first : a * b = lo + base * hi)
    (lower : lo * c = x + base * carryOut)
    (upper : hi * c + carryOut = y + base * z) :
    a * b * c = x + base * (y + base * z) := by
  rw [first, Nat.add_mul, Nat.mul_assoc base hi c, lower, ← upper, Nat.mul_add]
  omega

theorem limbOrder (base x y u v : Nat) (hx : x < base) (hy : y < base) :
    x + base * u < y + base * v ↔ u < v ∨ (u = v ∧ x < y) := by
  rcases Nat.lt_trichotomy u v with h | h | h
  · have hu := Nat.mul_le_mul_left base (Nat.succ_le_of_lt h)
    rw [Nat.mul_succ] at hu
    omega
  · subst v
    omega
  · have hv := Nat.mul_le_mul_left base (Nat.succ_le_of_lt h)
    rw [Nat.mul_succ] at hv
    omega

#print axioms cross
#print axioms carry
#print axioms limbOrder
end SharedBacking
