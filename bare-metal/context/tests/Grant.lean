import Std

namespace Grant

/- One cut per independently limited resource and live interval. Shared
   physical spans must be counted once in the fixed charge. -/
structure Cut where
  available : Nat
  fixed : Nat
  rate : Nat

def Fits (c : Cut) (k : Nat) : Prop :=
  c.fixed + k * c.rate ≤ c.available

def capacity (c : Cut) (demand : Nat) : Nat :=
  if c.available < c.fixed then 0
  else if c.rate = 0 then demand
  else min demand ((c.available - c.fixed) / c.rate)

theorem maximal (c : Cut) (k n : Nat) (hk : 0 < k) :
    k ≤ capacity c n ↔ k ≤ n ∧ Fits c k := by
  unfold capacity Fits
  split
  · omega
  split
  · rename_i h
    rw [h, Nat.mul_zero]
    omega
  · rename_i h
    rw [Nat.le_min, Nat.le_div_iff_mul_le (Nat.pos_of_ne_zero h)]
    omega

def joint : List Cut → Nat → Nat
  | [], n => n
  | c :: cs, n => capacity c (joint cs n)

theorem allCuts (cs : List Cut) (k n : Nat) (hk : 0 < k) :
    k ≤ joint cs n ↔ k ≤ n ∧ ∀ c ∈ cs, Fits c k := by
  induction cs with
  | nil => simp [joint]
  | cons c cs ih =>
    rw [joint, maximal _ _ _ hk, ih]
    simp only [List.forall_mem_cons]
    exact ⟨fun ⟨⟨h,t⟩,p⟩ => ⟨h,p,t⟩, fun ⟨h,p,t⟩ => ⟨⟨h,t⟩,p⟩⟩

/- A nonempty demand has an ordered partition into zero or more state
   transitions and exactly one terminal observation, each nonempty. -/
inductive Can (a b : Nat) : Nat → Prop where
  | finish (n : Nat) : 0 < n → n ≤ b → Can a b n
  | advance (k r : Nat) : 0 < k → k ≤ a → Can a b r → Can a b (k + r)

def width (n a b : Nat) : Nat :=
  if n ≤ b then n else if b = 0 then 0 else min a (n - 1)

theorem sufficient (n a b : Nat) :
    Can a b n ↔ 0 < n ∧ 0 < b ∧ (n ≤ b ∨ 0 < a) := by
  constructor
  · intro h
    induction h with
    | finish => omega
    | advance _ _ _ _ _ ih => omega
  · induction n with
    | zero => intro; omega
    | succ n ih =>
      intro h
      by_cases fit : n + 1 ≤ b
      · exact .finish _ (by omega) fit
      · rw [Nat.add_comm]
        exact .advance 1 n (by omega) (by omega) (ih (by omega))

theorem refuse (n a b : Nat) : width n a b = 0 ↔ ¬ Can a b n := by
  rw [sufficient]
  unfold width
  split <;> try split
  all_goals omega

theorem continuation (n a b : Nat) (h : Can a b n) (more : b < n) :
    0 < width n a b ∧ width n a b ≤ a ∧ Can a b (n - width n a b) ∧
    ∀ k ≤ a, Can a b (n - k) → k ≤ width n a b := by
  rw [sufficient] at h
  simp only [sufficient, width, if_neg (Nat.not_le.mpr more), if_neg (Nat.ne_of_gt h.2.1)]
  refine ⟨by omega, by omega, by omega, ?_⟩
  intro k _ _
  omega

#print axioms maximal
#print axioms allCuts
#print axioms sufficient
#print axioms refuse
#print axioms continuation
end Grant

namespace Grant

/- Translation validation of constant-division lowering. The lifted unsigned
   high product followed by a right shift is a division by p. This lemma
   checks a candidate multiplier m without trusting the compiler's choice. -/
theorem reciprocal (x d m p : Nat) (hd : 0 < d) (hp : 0 < p)
    (up : p ≤ m*d) (within : x*(m*d-p) < p) :
    x*m / p = x / d := by
  have low : (x/d)*p ≤ x*m := by
    apply Nat.le_of_mul_le_mul_right _ hd
    calc
      x / d * p * d = x / d * d * p := by rw [Nat.mul_right_comm]
      _ ≤ x * p := Nat.mul_le_mul_right _ (Nat.div_mul_le_self x d)
      _ ≤ x * (m * d) := Nat.mul_le_mul_left _ up
      _ = x * m * d := (Nat.mul_assoc _ _ _).symm
  have high : x*m < (x/d+1)*p := by
    apply Nat.lt_of_mul_lt_mul_right
    have successor : x+1 ≤ (x/d+1)*d := by
      have h := Nat.mod_lt x hd
      have g := Nat.mod_add_div x d
      rw [Nat.add_mul,Nat.one_mul,Nat.mul_comm (x/d)]
      omega
    calc
      x*m*d = x*p + x*(m*d-p) := by rw [Nat.mul_assoc, ← Nat.mul_add, Nat.add_sub_of_le up]
      _ < x*p + p := Nat.add_lt_add_left within _
      _ = (x+1)*p := (Nat.succ_mul x p).symm
      _ ≤ (x/d+1)*d*p := Nat.mul_le_mul_right _ successor
      _ = (x/d+1)*p*d := by rw [Nat.mul_right_comm]
  exact Nat.le_antisymm (Nat.le_of_lt_succ ((Nat.div_lt_iff_lt_mul hp).mpr high))
    ((Nat.le_div_iff_mul_le hp).mpr low)

#print axioms reciprocal
end Grant

namespace Grant

/- Reusing an existing readout incurs no position cost. A continuation may
   nevertheless have to evaluate a feedback edge. Each additional prediction
   has the same one-position prerequisite under the stationary contract. -/
theorem feedback (n limit a b : Nat) :
    let d := max n (if limit > 1 then 1 else 0)
    (d = 0 ∨ width d a b ≠ 0) ↔
      (n = 0 ∨ Can a b n) ∧ (∀ i, 1 ≤ i → i < limit → Can a b 1) := by
  dsimp only
  have h : (∀ i, 1 ≤ i → i < limit → Can a b 1) ↔ (1 < limit → Can a b 1) := by
    exact ⟨fun p => p 1 (by omega), fun p _ _ _ => p (by omega)⟩
  rw [h]
  simp only [ne_eq, refuse, sufficient]
  split <;> omega

theorem highShift (x d m bits shift : Nat)
    (hd : 0 < d) (word : x < 2^bits)
    (up : 2^(bits + shift) ≤ m*d)
    (within : (2^bits - 1)*(m*d - 2^(bits + shift)) < 2^(bits + shift)) :
    x*m / (2^bits) / (2^shift) = x / d := by
  rw [Nat.div_div_eq_div_mul, ← Nat.pow_add]
  apply reciprocal _ _ _ _ hd (Nat.pow_pos (by decide)) up
  exact Nat.lt_of_le_of_lt (Nat.mul_le_mul_right _ (show x ≤ 2^bits-1 by omega)) within

#print axioms feedback
#print axioms highShift
end Grant

namespace Grant

-- A positive obligation cannot be admitted by saturated subtraction.
theorem staged (physical stagedBytes growth request : Nat) (h : 0 < request) :
    request ≤ physical - stagedBytes - growth ↔
      stagedBytes + growth + request ≤ physical := by omega

-- A pushed view and its expired predecessor coexist at the write edge.
-- Entries already owned remain charged to the provider until reclaimed.
theorem incoming (past writes : Nat) :
    writes - (writes - (past + 1)) = min writes (past + 1) := by omega

-- Counts of opened or sealed groups telescope across execution cuts.
theorem compose (start mid last : Nat) (a : start ≤ mid) (b : mid ≤ last) :
    mid - start + (last - mid) = last - start := by omega

#print axioms staged
#print axioms incoming
#print axioms compose
end Grant
