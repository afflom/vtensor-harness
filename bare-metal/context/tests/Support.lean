import Std

namespace Support

/- Every demand resolves to an owner. A cached owner has complete
   dependency evidence and a missing owner uses a proved equivalent
   representation. Output order and multiplicity are observations. -/
theorem delivery {D K V : Type} (demands : List D) (owner : D → K)
    (reference : D → V) (run : K → V) (retained : K → Option V)
    (same : ∀ d, run (owner d) = reference d)
    (valid : ∀ k v, retained k = some v → v = run k) :
    (demands.map owner).map (fun k => (retained k).getD (run k)) =
    demands.map reference := by
  rw [List.map_map]
  apply List.map_congr_left
  intro d _
  simp only [Function.comp_apply]
  cases h : retained (owner d) with
  | none => exact same d
  | some v => exact (valid _ _ h).trans (same d)

/- Filtering misses never introduces an additional owner. No assumption
   about adjacency, key ordering or the number of consumers is needed. -/
theorem unresolved {K V : Type} (keys : List K) (valid : keys.Nodup)
    (retained : K → Option V) :
    (keys.filter (fun k => (retained k).isNone)).Nodup ∧
    ∀ k, k ∈ keys.filter (fun k => (retained k).isNone) ↔
      k ∈ keys ∧ retained k = none := by
  constructor
  · exact valid.filter _
  · simp

/- The support rewrite cancels a common positive extent in the integer
   work comparison. Allocator rounding is intentionally left opaque. -/
theorem cancel_extent (extent direct build : Nat) (live : 0 < extent) :
    extent * build < extent * direct ↔ build < direct :=
  Nat.mul_lt_mul_left live

theorem affordable (charge : Nat → Nat)
    (owners absent blocks term link view room : Nat)
    (admit : charge (blocks * term) * absent +
      (charge (blocks * owners * link) + charge (owners * view)) ≤ room) :
    charge (blocks * term) * absent ≤ room ∧
    charge (blocks * owners * link) + charge (owners * view) ≤
      room - charge (blocks * term) * absent := by
  omega

#print axioms delivery
#print axioms unresolved
#print axioms cancel_extent
#print axioms affordable
end Support
