import Std

namespace Transfers

-- The overlap predicate in transfer_law.forget is complete even for
-- addresses that cross the origin of a modular address space.
theorem overlap (a b n m modulus i j : Int)
    (hi : 0 ≤ i ∧ i < n) (hj : 0 ≤ j ∧ j < m)
    (hn : n ≤ modulus) (hm : m ≤ modulus)
    (hit : (a+i) % modulus = (b+j) % modulus) :
    (a-b) % modulus < m ∨ (b-a) % modulus < n := by
  by_cases h : i ≤ j
  · left
    rw [show a-b = (a+i)-(b+i) by omega, Int.sub_emod, hit,
        ← Int.sub_emod, show b+j-(b+i) = j-i by omega,
        Int.emod_eq_of_lt (by omega) (by omega)]
    omega
  · right
    rw [show b-a = (b+j)-(a+j) by omega, Int.sub_emod, ← hit,
        ← Int.sub_emod, show a+i-(a+j) = i-j by omega,
        Int.emod_eq_of_lt (by omega) (by omega)]
    omega

variable {Node Fact State : Type}

-- An arbitrary execution may take either arm of each branch and revisit
-- earlier instructions. Its length need not be known at analysis time.
inductive Visit (start : Node) (initial : State)
    (step : Node → State → Node → State → Prop) : Node → State → Prop where
  | entry : Visit start initial step start initial
  | next {p s q t} : Visit start initial step p s → step p s q t → Visit start initial step q t

-- Backward closure is necessary only on facts demanded by a consumer.
-- The edge premise quantifies over every predecessor, including back edges.
theorem projected (facts : Node → Fact → Prop) (holds : Fact → State → Prop)
    (start : Node) (initial : State) (step : Node → State → Node → State → Prop)
    (seed : ∀ f, facts start f → holds f initial)
    (edge : ∀ p s q t, step p s q t → (∀ f, facts p f → holds f s) →
      ∀ f, facts q f → holds f t)
    {q t} (visit : Visit start initial step q t) : ∀ f, facts q f → holds f t := by
  induction visit with
  | entry => exact seed
  | next _ h ih => exact edge _ _ _ _ h ih

-- Write footprints are predicates on addresses. A proof covers every
-- byte outside the footprint, including unaligned and partially aliased
-- observations. Disjointness does not imply permission to perform a write.
variable {Byte : Type}

def Covers (s : Int → Prop) (before after : Int → Byte) : Prop :=
  ∀ a, ¬ s a → after a = before a

theorem compose {s t : Int → Prop} {a b c : Int → Byte}
    (ab : Covers s a b) (bc : Covers t b c) :
    Covers (fun x => s x ∨ t x) a c := by
  intro x h
  exact (bc x (fun e => h (Or.inr e))).trans (ab x (fun e => h (Or.inl e)))

-- Translation into the caller frame commutes with modular addressing.
theorem rebase (base delta off i modulus : Int) :
    ((base + delta) % modulus + (off + i)) % modulus =
      (base + (delta + off) + i) % modulus := by
  rw [Int.emod_add_emod, show base + delta + (off + i) = base + (delta + off) + i by omega]

theorem protectedSpan (before after : Int → Byte) (base delta a b n m modulus : Int)
    (hn : n ≤ modulus) (hm : m ≤ modulus)
    (h : Covers (fun x => ∃ j, (0 ≤ j ∧ j < m) ∧
      x = ((base + delta) % modulus + (b + j)) % modulus) before after)
    (apart : ¬ ((a - (delta+b)) % modulus < m ∨ ((delta+b) - a) % modulus < n)) :
    ∀ i, (0 ≤ i ∧ i < n) →
      after ((base + a + i) % modulus) = before ((base + a + i) % modulus) := by
  intro i hi
  apply h
  rintro ⟨j, hj, hit⟩
  rw [rebase] at hit
  have nohit : ¬ (((base+a) - (base+(delta+b))) % modulus < m ∨
                    ((base+(delta+b)) - (base+a)) % modulus < n) := by
    rw [show base+a - (base+(delta+b)) = a - (delta+b) by omega,
        show base+(delta+b) - (base+a) = (delta+b) - a by omega]
    exact apart
  exact nohit (overlap _ _ _ _ _ _ _ hi hj hn hm hit)

-- Bounds for the lifted address graph are over integer endpoints. A
-- node can denote any incoming base, including a passed stack alias.
-- For finite results, local coverage and edge containment suffice at
-- arbitrary depth. A witness for each endpoint rules out over-reservation.
inductive Demand (localPoint : Node → Int → Prop) (edge : Node → Node → Int → Prop) :
    Node → Int → Prop where
  | own {p x} : localPoint p x → Demand localPoint edge p x
  | nested {p q d x} : edge p q d → Demand localPoint edge q x →
      Demand localPoint edge p (d+x)

theorem tight {localPoint : Node → Int → Prop} {edge : Node → Node → Int → Prop}
    (lo hi : Node → Int)
    (cover : ∀ p x, localPoint p x → lo p ≤ x ∧ x ≤ hi p)
    (includeEdge : ∀ p q d, edge p q d → lo p ≤ d+lo q ∧ d+hi q ≤ hi p)
    (p : Node) (low : Demand localPoint edge p (lo p))
    (high : Demand localPoint edge p (hi p)) (left right base : Int) :
    (∀ x, Demand localPoint edge p x → left ≤ base+x ∧ base+x ≤ right) ↔
      left-lo p ≤ base ∧ base ≤ right-hi p := by
  constructor
  · intro h
    have l := h _ low
    have r := h _ high
    omega
  · have bounded : ∀ u x, Demand localPoint edge u x → lo u ≤ x ∧ x ≤ hi u := by
      intro u x hx
      induction hx with
      | own w => exact cover _ _ w
      | nested e _ ih =>
        have inter := includeEdge _ _ _ e
        omega
    intro h x hx
    have b := bounded p x hx
    omega

-- The transfer law deals in modular machine addresses. Geometric
-- placement must fit in the actual address space before it can justify
-- an integer comparison at an accessed byte (exclusive upper endpoint).
theorem inside (left right modulus base lo hi x : Int)
    (domain : 0 ≤ left ∧ right ≤ modulus)
    (fit : left-lo ≤ base ∧ base ≤ right-hi)
    (byte : lo ≤ x ∧ x < hi) :
    (base+x) % modulus = base+x ∧ left ≤ base+x ∧ base+x < right := by
  exact ⟨Int.emod_eq_of_lt (by omega) (by omega), by omega, by omega⟩

#print axioms inside
#print axioms tight
#print axioms compose
#print axioms rebase
#print axioms protectedSpan
#print axioms overlap
#print axioms projected
end Transfers
