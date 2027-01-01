import Std

namespace Resolution
variable {A : Type} (seed : A → Prop) (rule : A → A → Prop)
    (enabled : A → Prop)

-- An absent rule is different from an enabled rule of arity zero.
inductive Derives : A → Prop
  | given (x) : seed x → Derives x
  | apply (x) : enabled x → (∀ y, rule x y → Derives y) → Derives x

-- A certificate is a ranked, closed set. The finite checker reconstructs
-- rank from publication order. No cycles can introduce their own authority.
theorem exactClosure (marked : A → Prop) (rank : A → Nat)
    (given : ∀ x, seed x → marked x)
    (closed : ∀ x, enabled x → (∀ y, rule x y → marked y) → marked x)
    (earlier : ∀ x, marked x → seed x ∨
      (enabled x ∧ ∀ y, rule x y → marked y ∧ rank y < rank x)) :
    ∀ x, marked x ↔ Derives seed rule enabled x := by
  intro x
  constructor
  · suffices h : ∀ n y, rank y < n → marked y → Derives seed rule enabled y from
      h (rank x + 1) x (Nat.lt_succ_self _)
    intro n
    induction n with
    | zero => intro y h; exact False.elim (Nat.not_lt_zero _ h)
    | succ n ih =>
      intro y lt my
      cases earlier y my with
      | inl fact => exact .given y fact
      | inr step =>
        apply Derives.apply y step.1
        intro z hz
        obtain ⟨mz, smaller⟩ := step.2 z hz
        exact ih z (Nat.lt_of_lt_of_le smaller (Nat.le_of_lt_succ lt)) mz
  · intro h
    induction h with
    | given y hy => exact given y hy
    | apply y hy _ ih => exact closed y hy ih

#print axioms exactClosure
end Resolution

namespace Resolution
variable {A : Type} (leaf known enabled : A → Prop) (edge : A → A → Prop)
  (rank : A → Nat) (finite : A → Prop) (needs : A → A → Prop)

-- The checker supplies the rank and the local support equations once.
-- This covers every future assignment of evidence to the same open leaves.
theorem specialize
    (inputs : ∀ x, leaf x → finite x ∧ ∀ z, needs x z ↔ z = x)
    (facts : ∀ x, known x → finite x ∧ ∀ z, ¬ needs x z)
    (step : ∀ x, enabled x → (∀ y, edge x y → finite y) →
      finite x ∧ ∀ z, needs x z ↔ ∃ y, edge x y ∧ needs y z)
    (earlier : ∀ x, finite x → known x ∨ leaf x ∨
      (enabled x ∧ ∀ y, edge x y → finite y ∧ rank y < rank x))
    (grant : A → Prop) :
    ∀ x, (finite x ∧ ∀ z, needs x z → grant z) ↔
      Derives (fun y => known y ∨ (leaf y ∧ grant y)) edge enabled x := by
  apply exactClosure _ _ _ _ rank
  · intro x h
    cases h with
    | inl k => exact ⟨(facts x k).1, fun z hz => False.elim ((facts x k).2 z hz)⟩
    | inr g =>
      have hx := inputs x g.1
      exact ⟨hx.1, fun z hz => ((hx.2 z).mp hz).symm ▸ g.2⟩
  · intro x e hy
    have hx := step x e (fun y h => (hy y h).1)
    refine ⟨hx.1, ?_⟩
    intro z hz
    obtain ⟨y,h,ny⟩ := (hx.2 z).mp hz
    exact (hy y h).2 z ny
  · intro x hx
    rcases earlier x hx.1 with k | l | ⟨e,hy⟩
    · exact .inl (.inl k)
    · exact .inl (.inr ⟨l,hx.2 x (((inputs x l).2 x).mpr rfl)⟩)
    · have eqn := step x e (fun y h => (hy y h).1)
      refine .inr ⟨e, ?_⟩
      intro y h
      exact ⟨⟨(hy y h).1, fun z hz => hx.2 z ((eqn.2 z).mpr ⟨y,h,hz⟩)⟩,(hy y h).2⟩

#print axioms specialize
end Resolution
