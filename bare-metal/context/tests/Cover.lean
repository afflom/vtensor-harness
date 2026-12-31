import Std

namespace Cover

/- A provider grants c participants. Every observation consumes one
   equal-size unit. Optimize the maximum work first, then the number of
   grants. No timing or OS scheduling assumption is used here. -/
def up (n c : Nat) := (n+c-1)/c
def cut (n m i : Nat) := i*n/m

theorem capacity {n c m : Nat} (positive : 0 < c) :
    up n c ≤ m ↔ n ≤ m*c := by
  unfold up
  rw [Nat.div_le_iff_le_mul positive]
  omega

theorem fits {n c : Nat} (positive : 0 < c) : n ≤ up n c * c :=
  (capacity positive).mp (Nat.le_refl _)

theorem nonempty {n c : Nat} (demand : 0 < n) (positive : 0 < c) :
    0 < up n c := by
  have h := fits (n:=n) positive
  apply Nat.pos_of_ne_zero
  intro h'
  have eq : up n c = 0 := by omega
  rw [eq,Nat.zero_mul] at h
  omega

theorem optimum {n c : Nat} (demand : 0 < n) (positive : 0 < c) :
    let peak := up n c
    let participants := up n peak
    0 < participants ∧ participants ≤ c ∧ participants ≤ n ∧
    n ≤ peak*participants ∧
    ∀ k p : Nat, k ≤ c → n ≤ p*k → peak ≤ p ∧ (peak = p → participants ≤ k) := by
  have hp := nonempty demand positive
  have hc := fits (n:=n) positive
  refine ⟨nonempty demand hp, (capacity hp).mpr ?_, (capacity hp).mpr ?_, ?_, ?_⟩
  · rw [Nat.mul_comm]
    exact hc
  · simpa using Nat.mul_le_mul_left n hp
  · rw [Nat.mul_comm]
    exact fits hp
  · intro k p granted possible
    refine ⟨(capacity positive).mpr (Nat.le_trans possible (Nat.mul_le_mul_left p granted)), ?_⟩
    intro h
    apply (capacity hp).mpr
    rw [h,Nat.mul_comm]
    exact possible

theorem endpoints {n m : Nat} (h : 0 < m) :
    cut n m 0 = 0 ∧ cut n m m = n := by
  simp [cut,Nat.mul_div_cancel_left _ h]

theorem balanced {n m : Nat} (h : 0 < m) (i : Nat) :
    cut n m i + n/m ≤ cut n m (i+1) ∧
    cut n m (i+1) ≤ cut n m i + up n m := by
  unfold cut
  rw [Nat.succ_mul]
  constructor
  · rw [← Nat.add_mul_div_right (i*n) (n/m) h]
    exact Nat.div_le_div_right (Nat.add_le_add_left (Nat.div_mul_le_self n m) _)
  · rw [← Nat.add_mul_div_right (i*n) (up n m) h]
    exact Nat.div_le_div_right (Nat.add_le_add_left (fits h) _)

theorem attained {n c : Nat} (demand : 0 < n) (positive : 0 < c) (i : Nat) :
    let m := up n (up n c)
    cut n m i < cut n m (i+1) ∧ cut n m (i+1) ≤ cut n m i + up n c := by
  obtain ⟨hm,_,small,room,_⟩ := optimum demand positive
  obtain ⟨left,right⟩ := balanced (n:=n) hm i
  have low := Nat.div_pos small hm
  have high := (capacity hm).mpr room
  exact ⟨Nat.lt_of_lt_of_le (Nat.lt_add_of_pos_right low) left,
    Nat.le_trans right (Nat.add_le_add_left high _)⟩

/- A packed rank r has one owner, even when its original extent crosses a
   cut. This inverse is independent of the runtime's forward iterator. -/
theorem owner {n m r : Nat} (positive : 0 < n) (workers : 0 < m) (i : Nat) :
    (cut n m i ≤ r ∧ r < cut n m (i+1)) ↔ ((r+1)*m-1)/n = i := by
  unfold cut
  have h := Nat.mul_pos (Nat.succ_pos r) workers
  rw [Nat.div_le_iff_le_mul workers,Nat.lt_iff_add_one_le,
    Nat.le_div_iff_mul_le workers,Nat.succ_mul,Nat.succ_mul] at *
  rw [Nat.eq_iff_le_and_ge, Nat.div_le_iff_le_mul positive, Nat.le_div_iff_mul_le positive]
  omega

theorem inRange {n m r : Nat} (hr : r < n) (workers : 0 < m) :
    ((r+1)*m-1)/n < m := by
  rw [Nat.div_lt_iff_lt_mul (by omega), Nat.mul_comm m n]
  have h : (r+1)*m ≤ n*m := Nat.mul_le_mul_right m hr
  have hn : 0 < (r+1)*m := Nat.mul_pos (Nat.succ_pos r) workers
  omega

theorem join (x y z : Nat) :
    min x (min y z) = min (min z x) y := by omega

end Cover
#print axioms Cover.optimum
#print axioms Cover.endpoints
#print axioms Cover.balanced
#print axioms Cover.attained
#print axioms Cover.owner
#print axioms Cover.inRange
#print axioms Cover.join
