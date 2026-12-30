import Std

namespace Frames

/- A consumer must own one disjoint complete row. Active input and
   successor storage have already been subtracted from available bytes. -/
def window (rows workers free width : Nat) :=
  min (min rows workers) (free / width)

theorem capacity (rows workers free width n : Nat) (hw : 0 < width) :
    n ≤ window rows workers free width ↔
      (n ≤ rows ∧ n ≤ workers) ∧ n * width ≤ free := by
  simp only [window, Nat.le_min, Nat.le_div_iff_mul_le hw]

theorem sufficient (rows workers free width : Nat) (hw : 0 < width) :
    window rows workers free width * width ≤ free :=
  ((capacity rows workers free width _ hw).mp (Nat.le_refl _)).2

theorem advance (rows workers free width : Nat)
    (hr : 0 < rows) (hp : 0 < workers) (hw : 0 < width) (hf : width ≤ free) :
    rows - window rows workers free width < rows := by
  have h : 1 ≤ window rows workers free width :=
    (capacity rows workers free width 1 hw).mpr ⟨⟨hr,hp⟩, by simpa using hf⟩
  omega

theorem disjoint (i j width : Nat) (before : i < j) :
    i * width + width ≤ j * width := by
  rw [← Nat.succ_mul]
  exact Nat.mul_le_mul_right width before

/- A successful join exposes the same ordered values for every partition
   preserving source order. Successive maps consume the previous output. -/
theorem partition {A B : Type} (observe : A → B) (chunks : List (List A)) :
    (chunks.map (List.map observe)).flatten = chunks.flatten.map observe := by
  induction chunks with
  | nil => rfl
  | cons chunk rest ih => simp only [List.map_cons, List.flatten_cons, List.map_append, ih]

theorem carry {A S : Type} (step : S → A → S) (initial : S) (xs ys : List A) :
    (xs ++ ys).foldl step initial = ys.foldl step (xs.foldl step initial) := by
  rw [List.foldl_append]

end Frames
#print axioms Frames.capacity
#print axioms Frames.sufficient
#print axioms Frames.advance
#print axioms Frames.disjoint
#print axioms Frames.partition
#print axioms Frames.carry
