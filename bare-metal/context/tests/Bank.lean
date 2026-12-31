import Std

namespace Bank

/- The typed projection uses half-open byte intervals. Arithmetic here is
   unbounded, with a separate obligation for the machine representation. -/
def pad (atByte alignment : Nat) := (atByte + alignment - 1) / alignment * alignment

theorem minimal (n a : Nat) (ha : 0 < a) :
    n ≤ pad n a ∧ ∀ k : Nat, n ≤ k*a → pad n a ≤ k*a := by
  unfold pad
  constructor
  · have h := Nat.mod_add_div (n+a-1) a
    have r := Nat.mod_lt (n+a-1) ha
    rw [Nat.mul_comm a] at h
    omega
  · intro k hk
    have h : (n+a-1) / a < k+1 := by
      rw [Nat.div_lt_iff_lt_mul ha, Nat.succ_mul]
      omega
    exact Nat.mul_le_mul_right _ (by omega)

theorem read_bound (base offset count unit limit : Nat)
    (h : base + count*unit ≤ limit) (index : offset < count) :
    base + offset*unit + unit ≤ limit := by
  have hi := Nat.mul_le_mul_right unit index
  rw [Nat.succ_mul] at hi
  omega

theorem split (start left right unit : Nat) :
    start + (left+right)*unit = start + left*unit + right*unit := by
  rw [Nat.add_mul, Nat.add_assoc]

theorem stack_grant (last a primaryOthers stride bound : Nat)
    (ha : 0 < a) (fit : pad last a + primaryOthers*stride < bound) :
    last ≤ pad last a ∧
    (∀ i, i < primaryOthers → pad last a + i*stride + stride < bound) ∧
    (∀ k, last ≤ k*a → pad last a + primaryOthers*stride ≤ k*a + primaryOthers*stride) := by
  refine ⟨(minimal _ _ ha).1, ?_, ?_⟩
  · intro i hi
    exact Nat.lt_of_le_of_lt (read_bound _ _ _ _ _ (Nat.le_refl _) hi) fit
  · intro k hk
    exact Nat.add_le_add_right ((minimal _ _ ha).2 k hk) _

theorem checked_advance (start span limit maximum : Nat) (physical : limit ≤ maximum) :
    start + span ≤ limit ↔ start + span ≤ maximum ∧ start + span ≤ limit := by
  omega

end Bank

#print axioms Bank.minimal
#print axioms Bank.read_bound
#print axioms Bank.split
#print axioms Bank.stack_grant
#print axioms Bank.checked_advance
