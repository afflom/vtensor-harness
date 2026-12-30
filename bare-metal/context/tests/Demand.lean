import Std

/- A finite schedule for one causal frontier. K can be an admitted weight
   extent or a pair (extent, exact activation). Uses can repeat, and their
   order is observable. Equality and evaluation must respect the key. -/
namespace Prism
variable {K V : Type} [DecidableEq K]

def intern (seen : List K) (key : K) : List K :=
  if key ∈ seen then seen else seen ++ [key]

def owners (xs : List K) := xs.foldl intern []

theorem cover (xs seen : List K) (k : K) :
    k ∈ xs.foldl intern seen ↔ k ∈ seen ∨ k ∈ xs := by
  induction xs generalizing seen with
  | nil => simp
  | cons a xs ih =>
    rw [List.foldl_cons, ih]
    by_cases h : a ∈ seen
    · simp only [intern, if_pos h, List.mem_cons]
      constructor
      · exact fun t => t.imp_right Or.inr
      · rintro (t | rfl | t)
        · exact Or.inl t
        · exact Or.inl h
        · exact Or.inr t
    · simp [intern, h, or_assoc]

theorem exact_owners (xs : List K) (k : K) : k ∈ owners xs ↔ k ∈ xs := by
  simp [owners,cover]

theorem unique_fold (xs seen : List K) (hs : seen.Nodup) :
    (xs.foldl intern seen).Nodup := by
  induction xs generalizing seen with
  | nil => exact hs
  | cons a xs ih =>
    rw [List.foldl_cons]
    apply ih
    unfold intern
    split
    · exact hs
    · rename_i h
      apply List.pairwise_append.mpr
      refine ⟨hs, by simp, ?_⟩
      intro x hx y hy eq
      obtain rfl := List.mem_singleton.mp hy
      exact h (eq ▸ hx)

theorem unique (xs : List K) : (owners xs).Nodup :=
  unique_fold xs [] (by simp)

theorem lower_bound (xs ys : List K) (h : xs.Nodup)
    (complete : ∀ k ∈ xs, k ∈ ys) : xs.length ≤ ys.length := by
  induction xs generalizing ys with
  | nil => simp
  | cons a xs ih =>
    obtain ⟨absent,rest⟩ := List.nodup_cons.mp h
    have present : a ∈ ys := complete a (by simp)
    have smaller := ih (ys.erase a) rest (by
      intro k hk
      have ne : k ≠ a := by intro e; subst k; contradiction
      exact (List.mem_erase_of_ne ne).mpr (complete k (by simp [hk])))
    rw [List.length_erase_of_mem present] at smaller
    have pos := List.length_pos_of_mem present
    simp only [List.length_cons]
    omega

theorem minimal (xs ys : List K) (complete : ∀ k ∈ xs, k ∈ ys) :
    (owners xs).length ≤ ys.length :=
  lower_bound _ _ (unique xs) (fun k hk => complete k ((exact_owners xs k).mp hk))

def resolve (eval : K → V) (keys : List K) (k : K) : Option V :=
  (keys.map (fun x => (x, eval x))).lookup k

theorem resolve_mem (eval : K → V) (keys : List K) (k : K) (hk : k ∈ keys) :
    resolve eval keys k = some (eval k) := by
  induction keys with
  | nil => contradiction
  | cons a keys ih =>
    by_cases eq : k = a
    · subst a; simp [resolve]
    · have rest := ih ((List.mem_cons.mp hk).resolve_left eq)
      have no : (k == a) = false := by simp [eq]
      simpa [resolve, List.lookup_cons, no] using rest

theorem ordered (eval : K → V) (xs : List K) :
    xs.map (resolve eval (owners xs)) = xs.map (fun x => some (eval x)) := by
  apply List.map_congr_left
  intro x h
  exact resolve_mem eval _ x ((exact_owners xs x).mpr h)

-- In particular the reduction can be non-associative and order-sensitive.
theorem same_reduction {S : Type} (step : S → Option V → S) (init : S)
    (eval : K → V) (xs : List K) :
    (xs.map (resolve eval (owners xs))).foldl step init =
      (xs.map (fun x => some (eval x))).foldl step init := by
  rw [ordered]

#print axioms unique
#print axioms minimal
#print axioms same_reduction
end Prism

namespace Context
/- A complete, immutable group has a payload and a location. A resumed
   archive has passed identity verification. A damaged extent is rejected
   before it can enter this model. The incomplete tail stays outside it. -/
variable {V : Type}
inductive Location where
  | active
  | archived
  | restored
  deriving DecidableEq

structure Group (α : Type) where
  value : α
  location : Location

def move (g : Group V) (wanted : Bool) : Group V :=
  match g.location, wanted with
  | .active, true => g
  | .archived, true => ⟨g.value, .restored⟩
  | .restored, true => g
  | _, false => ⟨g.value, .archived⟩

def needsWrite (g : Group V) (wanted : Bool) : Bool :=
  decide (g.location = .active) && !wanted

theorem residency (g : Group V) (wanted : Bool) :
    (move g wanted).value = g.value ∧
    ((move g wanted).location ≠ .archived ↔ wanted = true) := by
  rcases g with ⟨v, l⟩
  cases l <;> cases wanted <;> simp [move]

theorem stays_sealed (g : Group V) (closed : g.location ≠ .active)
    (decisions : List Bool) :
    (decisions.foldl move g).location ≠ .active := by
  induction decisions generalizing g with
  | nil => exact closed
  | cons b bs ih =>
    rw [List.foldl_cons]
    apply ih
    rcases g with ⟨v,l⟩
    cases l <;> cases b <;> simp_all [move]

theorem no_rewrite (g : Group V) (decisions : List Bool) (b : Bool) :
    needsWrite (decisions.foldl move (move g false)) b = false := by
  have closed : (move g false).location ≠ .active := by
    rcases g with ⟨v,l⟩
    cases l <;> simp [move]
  simp [needsWrite, stays_sealed _ closed decisions]

theorem selected_order {K S : Type} (history : K → Group V) (wanted : K → Bool)
    (ids : List K) (init : S) (step : S → V → S) :
    ((ids.map (fun k => (move (history k) (wanted k)).value)).foldl step init) =
    ((ids.map (fun k => (history k).value)).foldl step init) := by
  have same : ids.map (fun k => (move (history k) (wanted k)).value) =
      ids.map (fun k => (history k).value) :=
    List.map_congr_left (fun _ _ => (residency _ _).1)
  rw [same]

#print axioms residency
#print axioms no_rewrite
#print axioms selected_order
end Context

namespace Prism

/- One preparation per block and a separate ordered fold per activation.
   A block key includes its coordinate, so a packet can select exactly
   the codes and scales at that coordinate. No commutativity, associativity,
   or approximation property of the floating-point step is assumed. -/
theorem shared_preparation {Block Coeff Packet Sum : Type}
    (prepare : Block → Coeff) (step : Packet → Sum → Coeff → Sum)
    (blocks : List Block) (requests : List (Packet × Sum)) :
    blocks.foldl (fun states b =>
      let w := prepare b
      states.map (fun q => (q.1, step q.1 q.2 w))) requests =
    requests.map (fun q =>
      (q.1, blocks.foldl (fun s b => step q.1 s (prepare b)) q.2)) := by
  induction blocks generalizing requests with
  | nil => simp
  | cons b bs ih =>
    rw [List.foldl_cons, ih, List.map_map]
    rfl

#print axioms shared_preparation
end Prism

namespace Prism

/- Two activation sums and their corresponding minima have opposite
   order in the packed words. This equality composes by addition for
   any number of contributing pairs. -/
theorem dual_product (r a b m n : Int) :
    (a + b*r) * (n + m*r) =
    a*n + (a*m + b*n + (b*m)*r)*r := by
  grind

/- After biasing the low digit, the middle signed digit is exact.
   'high' is unrestricted and can include any discarded multiple of
   r². Rust checks the two digit bounds from the SDK geometry. -/
theorem dual_recovery (r half low wanted high : Int)
    (hr : 0 < r) (hl : 0 ≤ low + half) (hu : low + half < r)
    (wl : 0 ≤ wanted + half) (wu : wanted + half < r) :
    (((low + half + (wanted + high*r)*r) / r + half) % r) - half = wanted := by
  rw [Int.add_mul_ediv_right _ _ (by omega), Int.ediv_eq_zero_of_lt hl hu]
  rw [show 0 + (wanted + high*r) + half = wanted + half + high*r by omega]
  rw [Int.add_mul_emod_self_right, Int.emod_eq_of_lt wl wu]
  omega

#print axioms dual_product
#print axioms dual_recovery
end Prism

namespace Prism

/- Every row can select its own minimum independently.  A shared
   family of exact integer products serves all projections. -/
theorem partial_contraction {Group Minimum : Type}
    (groups : List Group) (s : Group → Int) (value : Minimum → Int)
    (table : Group → Minimum → Int)
    (law : ∀ i m, table i m = s i * value m)
    (rows : List (Group → Minimum)) :
    rows.map (fun row => (groups.map (fun g => table g (row g))).sum) =
    rows.map (fun row => (groups.map (fun g => s g * value (row g))).sum) := by
  simp only [law]

/- A signed low digit and an arbitrary high digit, before truncation. -/
theorem unpack_dual (r half x y : Int) (hr : 0 < r)
    (lo : 0 ≤ x + half) (hi : x + half < r) :
    (x + y*r + half) / r = y := by
  rw [show x + y*r + half = x + half + y*r by omega]
  rw [Int.add_mul_ediv_right _ _ (by omega), Int.ediv_eq_zero_of_lt lo hi]
  omega

#print axioms partial_contraction
#print axioms unpack_dual
end Prism

namespace Prism
/- Each signed pair is selected before the group factor. An expert may
   choose a different code, factor or activation for every occurrence. -/
theorem signed_pairs {Key : Type} (address : Int × Int → Key)
    (decode : Key → Int × Int)
    (exact : ∀ w, decode (address w) = w)
    (xs : List ((Int × Int) × (Int × Int))) (factor : Int) :
    factor * (xs.map (fun (a,w) => a.1 * (decode (address w)).1 +
      a.2 * (decode (address w)).2)).sum =
    factor * (xs.flatMap (fun (a,w) => [a.1 * w.1, a.2 * w.2])).sum := by
  congr 1
  induction xs with
  | nil => rfl
  | cons h t ih =>
    rcases h with ⟨a, w⟩
    simp only [exact] at ih
    simp only [List.map_cons, List.sum_cons, List.flatMap_cons, List.cons_append,
      List.nil_append, exact, ih, Int.add_assoc]

#print axioms signed_pairs
end Prism

namespace Prism

/- For an operation with several outputs, union just the live outputs'
   declared dependencies. Deduplication can neither add nor lose a right. -/
theorem working_set {Result Role : Type} [DecidableEq Role]
    (live : List Result) (reads : Result → List Role) (role : Role) :
    role ∈ owners (live.flatMap reads) ↔ ∃ r ∈ live, role ∈ reads r := by
  rw [exact_owners, List.mem_flatMap]

/- Interleaved projection slices. Even a transport that covers later
   experts cannot make their bytes part of the selected numerical span. -/
theorem expert_separation (base width pitch i j address : Nat)
    (fit : width ≤ pitch) (ordered : i < j)
    (inside : address < base + i * pitch + width) :
    address < base + j * pitch := by
  have h := Nat.mul_le_mul_right pitch (show i + 1 ≤ j from ordered)
  rw [Nat.add_mul, Nat.one_mul] at h
  omega

#print axioms working_set
#print axioms expert_separation
end Prism

namespace Prism

/- The packed provider can keep the correction in a register and
   the independent residue lanes in a vector. Projecting either state
   component must preserve every update and the declared final fold.
   No rewriting of a floating-point operation is assumed. -/
theorem split_registers {Block Scalar Lanes Output : Type}
    (correct : Scalar → Block → Scalar) (update : Lanes → Block → Lanes)
    (finish : Scalar → Lanes → Output) (blocks : List Block)
    (total : Scalar) (lanes : Lanes) :
    (let result := blocks.foldl
        (fun s b => (correct s.1 b, update s.2 b)) (total, lanes)
     finish result.1 result.2) =
    finish (blocks.foldl correct total) (blocks.foldl update lanes) := by
  induction blocks generalizing total lanes with
  | nil => rfl
  | cons b bs ih => exact ih (correct total b) (update lanes b)

/- The same step can serve distinct observations. Equality on the
   observations actually supplied suffices. The result still uses the
   consumer's own finalizer, including any final grid normalization. -/
theorem shared_update {Block S Output : Type}
    (step impl : S → Block → S) (finish : S → Output)
    (blocks : List Block) (init : S)
    (agrees : ∀ b ∈ blocks, ∀ s, impl s b = step s b) :
    finish (blocks.foldl impl init) = finish (blocks.foldl step init) := by
  induction blocks generalizing init with
  | nil => rfl
  | cons b bs ih =>
    rw [List.foldl_cons, List.foldl_cons, agrees b (by simp)]
    exact ih _ (fun x hx => agrees x (by simp [hx]))

#print axioms split_registers
#print axioms shared_update
end Prism
