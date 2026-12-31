import Std

namespace Evolution

/- Operators take ordered arguments and may fail. Values can encode any
row representation, including the exact bits after a rounding boundary.
A cut may replace an entire subterm only by its previously verified value. -/
inductive Term (Op Port : Type)
  | input (name : Port)
  | unary (op : Op) (arg : Term Op Port)
  | binary (op : Op) (left right : Term Op Port)

variable {Op Port V : Type}
variable (arg : Port → Option V) (unary : Op → V → Option V)
         (binary : Op → V → V → Option V)

def eval : Term Op Port → Option V
  | .input name => arg name
  | .unary op a => (eval a).bind (unary op)
  | .binary op a b => (eval a).bind fun x => (eval b).bind (binary op x)

def restore (record : Term Op Port → Option V) (t : Term Op Port) : Option V :=
  match record t with
    | some v => some v
    | none => match t with
      | .input name => arg name
      | .unary op a => (restore record a).bind (unary op)
      | .binary op a b => (restore record a).bind fun x => (restore record b).bind (binary op x)

theorem cut (record : Term Op Port → Option V)
    (provenance : ∀ t v, record t = some v → eval arg unary binary t = some v)
    (t : Term Op Port) :
    restore arg unary binary record t = eval arg unary binary t := by
  induction t with
  | input name =>
    cases recVal : record (.input name) with
    | none => simp [restore, recVal, eval]
    | some v => rw [provenance _ _ recVal]; simp [restore, recVal]
  | unary op a ih =>
    cases recVal : record (.unary op a) with
    | none => simp [restore, recVal, eval, ih]
    | some v => rw [provenance _ _ recVal]; simp [restore, recVal]
  | binary op a b ha hb =>
    cases recVal : record (.binary op a b) with
    | none => simp [restore, recVal, eval, ha, hb]
    | some v => rw [provenance _ _ recVal]; simp [restore, recVal]

/- If every unresolved port is retained, the new environment is
irrelevant beyond the cut. The new provider need not see the original
activation or any of the inputs to the observation-only branch. -/
def covered (record : Term Op Port → Option V) (available : Port → Prop) (t : Term Op Port) : Prop :=
  (∃ v, record t = some v) ∨ match t with
    | .input name => available name
    | .unary _ a => covered record available a
    | .binary _ a b => covered record available a ∧ covered record available b

theorem independent (record : Term Op Port → Option V) (available : Port → Prop)
    (replacement : Port → Option V) (agreement : ∀ p, available p → arg p = replacement p)
    (t : Term Op Port) (closed : covered record available t) :
    restore arg unary binary record t = restore replacement unary binary record t := by
  induction t with
  | input name =>
    rcases (show (∃ v, record (.input name) = some v) ∨ available name from by
      simpa [covered] using closed) with ⟨v, h⟩ | h
    · simp [restore, h]
    · simp [restore, agreement name h]
  | unary op a ih =>
    rw [covered] at closed
    rcases closed with ⟨v, h⟩ | h
    · simp [restore, h]
    · simp [restore, ih h]
  | binary op a b ha hb =>
    rw [covered] at closed
    rcases closed with ⟨v, h⟩ | h
    · simp [restore, h]
    · simp [restore, ha h.1, hb h.2]

theorem cyclic (h groups width j : Nat) (g : 0 < groups) (inside : j < width) :
    h % groups * width + j < groups * width := by
  have bound := Nat.mul_le_mul_right width (show h % groups + 1 ≤ groups from Nat.mod_lt h g)
  rw [Nat.add_mul, Nat.one_mul] at bound
  omega

/- Immutable groups may repeat. The state partition follows the head
ordinal, so a repeated pull cannot alias the destination of another head. -/
theorem disjoint (a b stride i j : Nat) (order : a < b)
    (left : i < stride) : a * stride + i < b * stride + j := by
  have bound := Nat.mul_le_mul_right stride (show a + 1 ≤ b from order)
  rw [Nat.add_mul, Nat.one_mul] at bound
  omega

end Evolution
#print axioms Evolution.cut
#print axioms Evolution.independent
#print axioms Evolution.cyclic
#print axioms Evolution.disjoint
