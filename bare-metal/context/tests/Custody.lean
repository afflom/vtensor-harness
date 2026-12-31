import Std

namespace Custody

-- The indicator of a free word is the parity of the endpoints up to
-- that word. A contiguous effect changes that parity exactly on [a,b).
def flip (current : Bool) (i a : Nat) : Bool :=
  if a ≤ i then !current else current

-- A finite prefix of the characteristic function counts all endpoints
-- through the requested coordinate. No traversal order of an AVL tree
-- or assumption about the total size of the domain appears in the law.
def parity (endpoint : Nat → Bool) : Nat → Bool
  | 0 => false
  | n+1 => if endpoint n then !parity endpoint n else parity endpoint n

def toggle (endpoint : Nat → Bool) (a : Nat) (i : Nat) : Bool :=
  if i = a then !endpoint i else endpoint i

theorem parityToggle (endpoint : Nat → Bool) (a n : Nat) :
    parity (toggle endpoint a) n =
      if a < n then !parity endpoint n else parity endpoint n := by
  induction n with
  | zero => simp [parity]
  | succ n ih =>
    rw [parity, ih, parity]
    by_cases h : n = a
    · subst a
      cases h' : endpoint n <;> simp [toggle, h']
    · have step : (a < n+1) ↔ (a < n) := by omega
      simp only [step]
      cases h' : endpoint n <;> by_cases above : a < n <;> simp [toggle, h, above, h']

theorem interval (free : Nat → Bool) (i a b : Nat) (ordered : a < b) :
    flip (flip (free i) i a) i b =
      if a ≤ i ∧ i < b then !(free i) else free i := by
  unfold flip
  by_cases hi : b ≤ i
  · simp [hi, Nat.le_trans (Nat.le_of_lt ordered) hi, Nat.not_lt.mpr hi]
  · simp [hi, Nat.lt_of_not_ge hi]

theorem symmetricDifference (endpoint : Nat → Bool) (i a b : Nat) (h : a < b) :
    parity (toggle (toggle endpoint a) b) (i+1) =
      if a ≤ i ∧ i < b then !parity endpoint (i+1) else parity endpoint (i+1) := by
  rw [parityToggle, parityToggle]
  simpa only [flip, Nat.lt_succ_iff] using
    (interval (fun j => parity endpoint (j+1)) i a b h)

theorem acquire (free : Nat → Bool) (a b : Nat) (ordered : a < b)
    (before : ∀ i, a ≤ i → i < b → free i = true) (i : Nat) :
    flip (flip (free i) i a) i b = (free i && !(decide (a ≤ i ∧ i < b))) := by
  rw [interval free i a b ordered]
  by_cases h : a ≤ i ∧ i < b
  · simp [h, before i h.1 h.2]
  · simp [h]

theorem release (free : Nat → Bool) (a b : Nat) (ordered : a < b)
    (before : ∀ i, a ≤ i → i < b → free i = false) (i : Nat) :
    flip (flip (free i) i a) i b = (free i || decide (a ≤ i ∧ i < b)) := by
  rw [interval free i a b ordered]
  by_cases h : a ≤ i ∧ i < b
  · simp [h, before i h.1 h.2]
  · simp [h]

-- The tightest sampled cut is a bound on reproducing precisely those
-- offsets. A different placement or lifetime can have a different cut.
theorem physical (low payload rounding holes held pins limit : Nat) :
    low + payload + rounding + holes + held + pins ≤ limit ↔
    low + payload + rounding + holes + held ≤ limit ∧
    pins ≤ limit - (low + payload + rounding + holes + held) := by omega

#print axioms parityToggle
#print axioms symmetricDifference
#print axioms interval
#print axioms acquire
#print axioms release
#print axioms physical
end Custody
