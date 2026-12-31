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

-- A singleton necessarily returns the backing. With any other owner
-- reference, only the individual charge is guaranteed to be released.
def guaranteed (b : Owner → Nat) (m : Nat) (xs : List (Owner × Nat)) : Prop :=
  ∀ left right owner n, xs = left ++ (owner, n) :: right →
    m ≤ n + if owner ∈ left.map Prod.fst ∨ owner ∈ right.map Prod.fst then 0 else b owner

theorem releaseBound (b : Owner → Nat) (m : Nat) (xs : List (Owner × Nat))
    (safe : guaranteed b m xs) : ∀ x ∈ releaseTrace b xs, m ≤ x := by
  induction xs with
  | nil => simp [releaseTrace]
  | cons entry rest ih =>
    obtain ⟨owner, payload⟩ := entry
    intro x hx
    rw [releaseTrace, List.mem_cons] at hx
    rcases hx with h | h
    · subst x
      have bound := safe [] rest owner payload rfl
      by_cases occ : owner ∈ rest.map Prod.fst
      · rw [if_pos (Or.inr occ)] at bound
        rwa [if_pos occ]
      · have absent : ¬ (owner ∈ ([] : List (Owner × Nat)).map Prod.fst ∨ owner ∈ rest.map Prod.fst) :=
          fun h => h.elim (fun bad => nomatch bad) occ
        rw [if_neg absent] at bound
        rwa [if_neg occ]
    · apply ih _ x h
      intro left right o n eq
      have bound := safe ((owner, payload) :: left) right o n (by simp [eq])
      simp only [List.map_cons, List.mem_cons] at bound
      by_cases shared : o ∈ left.map Prod.fst ∨ o ∈ right.map Prod.fst
      · rw [if_pos shared]
        have present : (o = owner ∨ o ∈ left.map Prod.fst) ∨ o ∈ right.map Prod.fst :=
          shared.elim (fun e => Or.inl (Or.inr e)) Or.inr
        rw [if_pos present] at bound
        exact bound
      · rw [if_neg shared]
        split at bound <;> omega

theorem prefixCharge (xs : List Nat) (m k : Nat) (lower : ∀ x ∈ xs, m ≤ x)
    (fits : k ≤ xs.length) : k * m ≤ (xs.take k).sum := by
  induction k generalizing xs with
  | zero => simp
  | succ k ih =>
    cases xs with
    | nil => simp at fits
    | cons x xs =>
      rw [List.take_succ_cons, List.sum_cons, Nat.succ_mul]
      have head := lower x (by simp)
      have tail := ih xs (fun y hy => lower y (by simp [hy])) (by simpa using fits)
      omega

def ceiling (debt m : Nat) : Nat := debt / m + if debt % m = 0 then 0 else 1

theorem covers (debt m : Nat) (positive : 0 < m) : debt ≤ ceiling debt m * m := by
  have exactSum := Nat.div_add_mod debt m
  have small := Nat.mod_lt debt positive
  rw [ceiling, Nat.add_mul, Nat.mul_comm (debt / m) m]
  split <;> simp <;> omega

-- The suffix still owns its charges in the ledger. Only the candidate
-- coordinates outside this prefix can be omitted from the physical sort.
theorem cut (b : Owner → Nat) (xs : List (Owner × Nat)) (capacity m : Nat)
    (safe : guaranteed b m xs) (positive : 0 < m) :
    let charges := releaseTrace b xs
    victims capacity charges ≤ min charges.length (ceiling (charges.sum - capacity) m) := by
  let charges := releaseTrace b xs
  let k := ceiling (charges.sum - capacity) m
  have small := exhausted capacity charges
  refine Nat.le_min.mpr ⟨small, ?_⟩
  by_cases enough : k ≤ charges.length
  · apply minimal
    have bound := prefixCharge charges m k (releaseBound b m xs safe) enough
    have need : charges.sum - capacity ≤ k * m := covers _ _ positive
    have split : (charges.take k).sum + (charges.drop k).sum = charges.sum := by
      rw [← List.sum_append, List.take_append_drop]
    change (charges.drop k).sum ≤ capacity
    omega
  · exact Nat.le_trans small (Nat.le_of_not_ge enough)

#print axioms releaseBound
#print axioms prefixCharge
#print axioms covers
#print axioms cut

-- The original sorted execution and the partial one withdraw the same
-- coordinates in the same order. The omitted suffix can be sorted in
-- the proof, but the runtime has no dependency on that ordering.
theorem orderedCut {Row : Type} (le : Row → Row → Bool)
    (trans : ∀ a b c, le a b → le b c → le a c)
    (total : ∀ a b, (le a b || le b a) = true)
    (antisymm : ∀ a b, le a b → le b a → a = b)
    (whole kept omitted : List Row)
    (complete : whole.Pairwise fun a b => le a b)
    (partialOrder : kept.Pairwise fun a b => le a b)
    (permutation : whole.Perm (kept ++ omitted))
    (partition : ∀ a ∈ kept, ∀ b ∈ omitted, le a b)
    (entry : Row → Owner × Nat) (b : Owner → Nat) (capacity m : Nat)
    (safe : guaranteed b m (whole.map entry)) (positive : 0 < m)
    (bound : let costs := releaseTrace b (whole.map entry)
             min costs.length (ceiling (costs.sum - capacity) m) ≤ kept.length) :
    let count := victims capacity (releaseTrace b (whole.map entry))
    whole.take count = kept.take count := by
  have suffixPerm := List.mergeSort_perm omitted le
  have allOrdered : (kept ++ omitted.mergeSort le).Pairwise (fun a b => le a b) := by
    apply List.pairwise_append.mpr
    refine ⟨partialOrder, List.pairwise_mergeSort trans total omitted, ?_⟩
    intro x hx y hy
    exact partition x hx y (suffixPerm.mem_iff.mp hy)
  have same := List.Perm.eq_of_pairwise (fun x y _ _ => antisymm x y)
    complete allOrdered (permutation.trans (suffixPerm.symm.append_left kept))
  let count := victims capacity (releaseTrace b (whole.map entry))
  have enough : count ≤ kept.length := Nat.le_trans (cut b (whole.map entry) capacity m safe positive) bound
  change whole.take count = kept.take count
  exact (congrArg (List.take count) same).trans (List.take_append_of_le_length enough)

#print axioms orderedCut
end SharedBacking
