import Std

namespace Intervals

def inside (a b x : Nat) := a ≤ x ∧ x < b

/- Pointwise set equality suffices even when either residual is empty. -/
theorem difference {a b s t : Nat} (left : a ≤ s) (fits : s ≤ t)
    (right : t ≤ b) (x : Nat) :
    (inside a b x ∧ ¬ inside s t x) ↔ (inside a s x ∨ inside t b x) := by
  unfold inside
  omega

theorem conservation {a b s t : Nat} (left : a ≤ s) (fits : s ≤ t)
    (right : t ≤ b) : (s - a) + (t - s) + (b - t) = b - a := by omega

theorem join {a b s t : Nat} (left : a ≤ s) (fits : s ≤ t)
    (right : t ≤ b) (x : Nat) :
    inside a b x ↔ (inside a s x ∨ inside s t x ∨ inside t b x) := by
  unfold inside
  omega

/- If the lowest admissible address fails, a later address in the same
   interval cannot help. The addition-free machine check cannot wrap. -/
theorem witness {a first size b : Nat} (lower : a ≤ first)
    (allowed : Nat → Prop) (valid : allowed first)
    (least : ∀ s, a ≤ s → allowed s → first ≤ s) :
    (first ≤ b ∧ size ≤ b - first) ↔
    (∃ s, a ≤ s ∧ allowed s ∧ s + size ≤ b) := by
  constructor
  · intro h
    exact ⟨first, lower, valid, by omega⟩
  · rintro ⟨s, bound, ok, space⟩
    have h := least s bound ok
    omega

def ceiling (a q : Nat) := (a + q - 1) / q * q

theorem minimal (a q : Nat) (pos : 0 < q) :
    a ≤ ceiling a q ∧ ∀ n, a ≤ n * q → ceiling a q ≤ n * q := by
  unfold ceiling
  constructor
  · have h := Nat.mod_lt (a + q - 1) pos
    have e := Nat.mod_add_div (a + q - 1) q
    rw [Nat.mul_comm]
    omega
  · intro n bound
    apply Nat.mul_le_mul_right
    apply Nat.lt_succ_iff.mp
    rw [Nat.div_lt_iff_lt_mul pos, Nat.succ_mul]
    omega

/- Each nonempty fragment holds the record in its own bytes. -/
theorem room {i j q : Nat} (more : i*q < j*q) :
    q ≤ j*q - i*q := by
  have h : i < j := by
    apply Nat.lt_of_not_ge
    intro hn
    have hh := Nat.mul_le_mul_right q hn
    omega
  have k := Nat.mul_le_mul_right q (show i+1 ≤ j by omega)
  rw [Nat.succ_mul] at k
  omega

/- Publication operates on page boundaries. New slots cannot overlap any
   pre-existing live address even if the prior mark exceeded the last one. -/
theorem reclaimed {limit old live : Nat} (held : live ≤ old) (slot : Nat) :
    (limit - old ≤ slot ∧ slot < limit - live) ↔
      (slot < limit ∧ live ≤ limit - 1 - slot ∧ limit - 1 - slot < old) := by
  omega

theorem pinned {limit first slot count : Nat} (present : slot < limit - first)
    (enough : count ≤ slot + 1) :
    first ≤ limit - 1 - slot ∧ limit - 1 - slot + count ≤ limit := by omega

inductive Tree where
  | empty
  | node (l : Tree) (width : Nat) (r : Tree)

def rows : Tree → List Nat
  | .empty => []
  | .node l w r => rows l ++ w :: rows r

def largest : Tree → Nat
  | .empty => 0
  | .node l w r => max (max w (largest l)) (largest r)

theorem prune (t : Tree) (w need : Nat) (small : largest t < need) (present : w ∈ rows t) :
    w < need := by
  induction t with
  | empty => simp [rows] at present
  | node l v r il ir =>
    simp only [largest, Nat.max_lt] at small
    simp only [rows, List.mem_append, List.mem_cons] at present
    rcases present with pl | eq | pr
    · exact il small.1.2 pl
    · exact eq.symm ▸ small.1.1
    · exact ir small.2 pr

open Tree

theorem associate (a b c : Tree) (x y : Nat) :
    rows (node (node a x b) y c) = rows (node a x (node b y c)) ∧
    largest (node (node a x b) y c) = largest (node a x (node b y c)) := by
  constructor
  · simp [rows, List.append_assoc]
  · simp only [largest, Nat.max_comm, Nat.max_left_comm]

theorem pivot (a b c d : Tree) (x y z : Nat) :
    rows (node (node a x (node b y c)) z d) = rows (node (node a x b) y (node c z d)) ∧
    largest (node (node a x (node b y c)) z d) =
      largest (node (node a x b) y (node c z d)) := by
  constructor
  · simp [rows, List.append_assoc]
  · simp only [largest, Nat.max_comm, Nat.max_left_comm]

def height : Tree → Nat
  | .empty => 0
  | .node l _ r => max (height l) (height r) + 1

def balanced : Tree → Prop
  | .empty => True
  | .node l _ r => balanced l ∧ balanced r ∧
    height l ≤ height r + 1 ∧ height r ≤ height l + 1

theorem population (t : Tree) (h : balanced t) :
    2 ^ (height t / 2) ≤ (rows t).length + 1 := by
  induction t with
  | empty => simp [height, rows]
  | node l w r il ir =>
    obtain ⟨hl, hr, lr, rl⟩ := h
    specialize il hl
    specialize ir hr
    simp only [height, rows, List.length_append, List.length_cons]
    by_cases zero : (max (height l) (height r) + 1) / 2 = 0
    · rw [zero, Nat.pow_zero]; omega
    let k := (max (height l) (height r) + 1) / 2 - 1
    have left : 2 ^ k ≤ (rows l).length + 1 :=
      Nat.le_trans (Nat.pow_le_pow_right (by decide) (by unfold k; omega)) il
    have right : 2 ^ k ≤ (rows r).length + 1 :=
      Nat.le_trans (Nat.pow_le_pow_right (by decide) (by unfold k; omega)) ir
    have hk : (max (height l) (height r) + 1) / 2 = k + 1 := by unfold k; omega
    rw [hk, Nat.pow_succ]; omega

theorem rankBound (t : Tree) (bits : Nat) (h : balanced t)
    (fits : (rows t).length + 1 < 2 ^ bits) : height t < 2 * bits := by
  apply Nat.lt_of_not_ge
  intro bad
  have tooMany : 2 ^ bits ≤ 2 ^ (height t / 2) :=
    Nat.pow_le_pow_right (by decide) (by omega)
  have pop := population t h
  omega

theorem residues (a b h q : Nat) (pos : 0 < q) (fits : h < q * q) :
    let low := q * a + h % q
    let high := q * b + h / q
    low - low % q = q * a ∧ high - high % q = q * b ∧
      low % q + high % q * q = h := by
  have l := Nat.mod_lt h pos
  have r := (Nat.div_lt_iff_lt_mul pos).mpr fits
  simp only [Nat.mul_add_mod, Nat.mod_eq_of_lt l, Nat.mod_eq_of_lt r]
  rw [Nat.mul_comm (h / q) q, Nat.mod_add_div]
  omega

/- Local height postconditions for either heavy side. a is outside, d is
   the opposite child. Reflection swaps children without changing maxima.
   Only a unit change in one child is permitted at a splice. -/
def close (a b : Nat) := a ≤ b + 1 ∧ b ≤ a + 1
def above (a b : Nat) := max a b + 1

theorem singleBalance (a b d : Nat) (valid : close a b)
    (imbalance : above a b = d + 2) (outer : b ≤ a) :
    close b d ∧ close a (above b d) ∧
    (above a (above b d) = d + 2 ∨ above a (above b d) = d + 3) := by
  unfold close above at *
  omega

theorem doubleBalance (a b c d : Nat) (valid : close b c)
    (child : close a (above b c)) (imbalance : above a (above b c) = d + 2)
    (inner : a < above b c) :
    close a b ∧ close c d ∧ close (above a b) (above c d) ∧
    above (above a b) (above c d) = d + 2 := by
  unfold close above at *
  omega

/- 'fits i w' may depend on the actual address of gap i. A width
   alone need not imply a fit. Equal widths need not agree. -/
def linear (fits : Nat → Nat → Bool) : List Nat → Nat → Option Nat
  | [], _ => none
  | w :: ws, i => if fits i w then some i else linear fits ws (i+1)

def seek (need : Nat) (fits : Nat → Nat → Bool) : Tree → Nat → Option Nat
  | .empty, _ => none
  | .node l w r, i =>
    if largest (.node l w r) < need then none
    else
      match seek need fits l i with
      | some atGap => some atGap
      | none =>
        let j := i + (rows l).length
        if fits j w then some j else seek need fits r (j+1)

theorem splitList (fits : Nat → Nat → Bool) (a b : List Nat) (i : Nat) :
    linear fits (a ++ b) i =
    match linear fits a i with
    | some k => some k
    | none => linear fits b (i + a.length) := by
  induction a generalizing i with
  | nil => simp [linear]
  | cons x xs ih =>
    simp only [List.cons_append, List.length_cons, linear]
    split
    · rfl
    · rw [ih]
      rw [show i + 1 + xs.length = i + (xs.length + 1) by omega]

theorem noWitness (fits : Nat → Nat → Bool) (a : List Nat) (i : Nat)
    (refuse : ∀ w ∈ a, ∀ j, fits j w = false) : linear fits a i = none := by
  induction a generalizing i with
  | nil => rfl
  | cons x xs ih =>
    simp only [linear, refuse x (by simp) i, Bool.false_eq_true, if_false]
    exact ih (i+1) (fun w h => refuse w (by simp [h]))

theorem searchEquivalence (need : Nat) (fits : Nat → Nat → Bool)
    (necessary : ∀ j w, w < need → fits j w = false) (t : Tree) (i : Nat) :
    seek need fits t i = linear fits (rows t) i := by
  induction t generalizing i with
  | empty => rfl
  | node l w r il ir =>
    rw [seek]
    split
    · next small =>
        exact (noWitness fits _ i (fun x h j => necessary j x (prune _ _ _ small h))).symm
    · rw [rows, splitList, il]
      simp only [linear, ir]

end Intervals
#print axioms Intervals.difference
#print axioms Intervals.conservation
#print axioms Intervals.join
#print axioms Intervals.witness
#print axioms Intervals.minimal
#print axioms Intervals.room
#print axioms Intervals.reclaimed
#print axioms Intervals.pinned
#print axioms Intervals.prune
#print axioms Intervals.associate
#print axioms Intervals.pivot
#print axioms Intervals.population
#print axioms Intervals.rankBound
#print axioms Intervals.residues
#print axioms Intervals.singleBalance
#print axioms Intervals.doubleBalance
#print axioms Intervals.searchEquivalence
