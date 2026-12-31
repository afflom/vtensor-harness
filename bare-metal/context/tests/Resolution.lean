import Frontier

namespace ProductResolution

open CausalRegions

variable {Key Result : Type}

/- The sparse read index carries only established coordinates. A demand
   can be an operand, a compound operation or any exact computed view.
   The evidence for a hit belongs to the entire key. -/
def hits (known : Key → Option Result) : Nat → List Key → List Nat
  | _, [] => []
  | first, x :: xs =>
    let rest := hits known (first+1) xs
    if (known x).isSome then first :: rest else rest

theorem lower (known : Key → Option Result) (first : Nat) (xs : List Key) :
    ∀ n ∈ hits known first xs, first ≤ n := by
  induction xs generalizing first with
  | nil => simp [hits]
  | cons x xs ih =>
    intro n h
    simp only [hits] at h
    split at h
    · rcases List.mem_cons.mp h with h|h
      · exact Nat.le_of_eq h.symm
      · exact Nat.le_of_succ_le (ih (first+1) n h)
    · exact Nat.le_of_succ_le (ih (first+1) n h)

theorem ordered (known : Key → Option Result) (first : Nat) (xs : List Key) :
    (hits known first xs).Pairwise (· < ·) := by
  induction xs generalizing first with
  | nil => simp [hits]
  | cons x xs ih =>
    simp only [hits]
    split
    · exact List.pairwise_cons.mpr ⟨lower known (first+1) xs, ih (first+1)⟩
    · exact ih (first+1)

/- Read half-open gaps between successive known positions. The trailing
   slice is the only read when the sparse index is empty. -/
def gaps (source : List Key) : Nat → List Nat → List Key
  | first, [] => source.drop first
  | first, i :: rest =>
    (source.drop first).take (i-first) ++ gaps source (i+1) rest

theorem sparse (known : Key → Option Result) (source xs : List Key)
    (first : Nat) (tail : source.drop first = xs) :
    gaps source first (hits known first xs) = missing known xs := by
  induction xs generalizing first with
  | nil => simp [hits, gaps, missing, tail]
  | cons x xs ih =>
    have later : source.drop (first+1) = xs := by
      rw [← List.drop_drop, tail]
      rfl
    have rest := ih (first+1) later
    cases h : known x with
    | some v =>
      simp only [hits, h, Option.isSome_some, ↓reduceIte, gaps, Nat.sub_self,
        List.take_zero, List.nil_append, rest]
      simp [missing, h]
    | none =>
      have advance :
          gaps source first (hits known (first+1) xs) =
            x :: gaps source (first+1) (hits known (first+1) xs) := by
        cases eq : hits known (first+1) xs with
        | nil => simp [gaps, tail, later]
        | cons i is =>
          have bound := lower known (first+1) xs i (by rw [eq]; exact List.mem_cons_self)
          have extent : i-first = (i-(first+1))+1 := by omega
          simp only [gaps, tail, later, extent, List.take_succ_cons, List.cons_append]
      simp [hits, h, advance, rest, missing]

theorem cardinality (known : Key → Option Result) (xs : List Key) (first : Nat) :
    (missing known xs).length + (hits known first xs).length = xs.length := by
  induction xs generalizing first with
  | nil => simp [hits, missing]
  | cons x xs ih =>
    specialize ih (first+1)
    unfold missing at *
    cases h : known x <;> simp [hits, h] <;> omega

theorem completion (known : Key → Option Result) (run : Key → Result)
    (valid : ∀ x v, known x = some v → v = run x) (xs : List Key) :
    let unresolved := gaps xs 0 (hits known 0 xs)
    unresolved.length = xs.length - (hits known 0 xs).length ∧
    compose known xs (unresolved.map run) = some (xs.map run) := by
  dsimp only
  rw [sparse known xs xs 0 (by simp)]
  exact ⟨by have h := cardinality known xs 0; omega, (orderedResolution known run valid xs _).mpr rfl⟩

-- The amount compared against the retention budget includes the input
-- only if the store would have to establish a new owner. Payload charge
-- is strictly positive, even when its input is already present.
theorem capacity (available reserve history live payload extra : Nat)
    (charged : 0 < payload) :
    let room := available - reserve - history - live
    (payload ≤ room ∧ extra ≤ room - payload) ↔
      reserve + history + live + payload + extra ≤ available := by
  dsimp only
  omega

-- Amortized execution ticks are a quotient. It is invalid to treat the
-- sum of per-input quotes as the observed stream duration in general.
theorem pricing (elapsed count : Nat) (demand : 0 < count) :
    count * (elapsed / count) + elapsed % count = elapsed ∧
      elapsed % count < count := by
  exact ⟨Nat.div_add_mod elapsed count, Nat.mod_lt elapsed demand⟩

#print axioms lower
#print axioms ordered
#print axioms sparse
#print axioms cardinality
#print axioms completion
#print axioms capacity
#print axioms pricing

end ProductResolution
