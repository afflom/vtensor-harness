import Std

namespace Selection

/- Natural ceiling with no addition to the dividend on the machine. -/
def issues (n w : Nat) := if n = 0 then 0 else (n-1)/w + 1

theorem fits (n w k : Nat) (hw : 0 < w) :
    issues n w ≤ k ↔ n ≤ k*w := by
  by_cases h : n = 0
  · simp [issues, h]
  rw [issues, if_neg h, Nat.succ_le_iff, Nat.div_lt_iff_lt_mul hw]
  omega

theorem jump (n w : Nat) (hw : 0 < w) (hq : 1 < issues n w) :
    w < issues n (issues n w - 1) := by
  rw [← Nat.not_le, fits _ _ _ (by omega), Nat.mul_comm]
  exact fun h => (Nat.not_le.mpr (Nat.sub_lt (by omega) (by omega)))
    ((fits n w _ hw).mpr h)

/- A later index has a smaller cost in requests exactly when it reaches
   the next breakpoint. This also handles non-square plateaus. -/
theorem change (n w v : Nat) (hv : 0 < v) (hq : 1 < issues n w) :
    issues n (issues n w - 1) ≤ v ↔ issues n v < issues n w := by
  rw [fits _ _ _ (by omega), Nat.mul_comm, ← fits n v _ hv]
  omega

theorem plateau (n w v : Nat) (hw : 0 < w) (order : w ≤ v)
    (before : 1 < issues n w → v < issues n (issues n w - 1)) :
    issues n v = issues n w := by
  have hv : 0 < v := by omega
  have upper := (fits n v (issues n w) hv).mpr
    (Nat.le_trans ((fits n w _ hw).mp (Nat.le_refl _)) (Nat.mul_le_mul_left _ order))
  by_cases h : 1 < issues n w
  · have low := mt (change n w v hv h).mpr (Nat.not_le.mpr (before h))
    omega
  by_cases z : n = 0
  · simp [issues,z]
  have pos : 0 < issues n v := by simp [issues,z]
  omega

def total (ns : List Nat) (w : Nat) := (ns.map (fun n => issues n w)).sum

theorem union (ns : List Nat) (w v : Nat) (hw : 0 < w) (order : w ≤ v)
    (before : ∀ n ∈ ns, 1 < issues n w → v < issues n (issues n w - 1)) :
    total ns v = total ns w := by
  unfold total
  exact congrArg List.sum (List.map_congr_left (fun n h => plateau n w v hw order (before n h)))

theorem dominates (ns : List Nat) (w v d e restore saved : Nat)
    (hw : 0 < w) (order : w ≤ v) (monotone : d ≤ e)
    (before : ∀ n ∈ ns, 1 < issues n w → v < issues n (issues n w - 1)) :
    d*restore + saved*total ns w ≤ e*restore + saved*total ns v := by
  rw [union ns w v hw order before]
  exact Nat.add_le_add_right (Nat.mul_le_mul_right _ monotone) _

/- Complete spans have positive sizes and ordered cumulative ends.
   Every residual issue is charged to at least one distinct page. -/
theorem bounded (ns : List Nat) (w : Nat) (hw : 0 < w) :
    total ns w ≤ ns.sum := by
  induction ns with
  | nil => simp [total]
  | cons n ns ih =>
    have h : issues n w ≤ n := (fits n w n hw).mpr (by
      simpa using Nat.mul_le_mul_left n (show 1 ≤ w from hw))
    exact Nat.add_le_add h ih

theorem cardinality (ns : List Nat) (w : Nat)
    (covers : ∀ n ∈ ns, 0 < n ∧ n ≤ w) :
    total ns w = ns.length := by
  induction ns with
  | nil => rfl
  | cons n ns ih =>
    obtain ⟨hn,hw⟩ := covers n (by simp)
    have h : issues n w = 1 := by
      have ht : issues n w ≤ 1 := (fits n w 1 (by omega)).mpr (by simpa using hw)
      have hp : 0 < issues n w := by simp [issues,Nat.ne_of_gt hn]
      omega
    have tail := ih (fun m hm => covers m (by simp [hm]))
    change issues n w + total ns w = _
    rw [h, tail, List.length_cons, Nat.add_comm]

theorem displacement (v w held : Nat) (order : v ≤ w) :
    (if v ≤ 1 then 0 else v-held) ≤ (if w ≤ 1 then 0 else w-held) := by
  split <;> split <;> omega

end Selection

#print axioms Selection.fits
#print axioms Selection.jump
#print axioms Selection.change
#print axioms Selection.plateau
#print axioms Selection.union
#print axioms Selection.dominates
#print axioms Selection.bounded
#print axioms Selection.cardinality
#print axioms Selection.displacement
