import Std

namespace Fields

/- Each ordinal used by a physical record can be decoded to its logical
   outer and inner coordinates. The bound on the inner coordinate is an
   obligation of the shape checker. -/
theorem axis_roundtrip (outer inner extent : Nat) (hi : inner < extent) :
    (inner + extent * outer) / extent = outer ∧
    (inner + extent * outer) % extent = inner := by
  exact (Nat.div_mod_unique (by omega : 0 < extent)).mpr ⟨rfl, hi⟩

/- Splitting a bit projection into a byte load and a residual shift is
   independent of the number of lanes and the number of array elements. -/
theorem packed_address (origin i width count : Nat) :
    origin + i * width =
    origin + i / count * (count * width) + i % count * width := by
  rw [Nat.add_assoc, ← Nat.mul_assoc, ← Nat.add_mul, Nat.mul_comm (i / count)]
  rw [Nat.div_add_mod]

/- Little-endian extraction of any field of a concatenated record. This
   covers the split affine headers as well as sign selectors sharing a
   physical word with another field. -/
theorem field_value (low digit high base radix : Nat)
    (hl : low < base) (hd : digit < radix) :
    ((low + base * (digit + radix * high)) / base) % radix = digit := by
  rw [(axis_roundtrip _ _ _ hl).1, (axis_roundtrip _ _ _ hd).2]

/- Linking an addressed row stride at admission and indexing a strided
   family gives the same byte as indexing the row's individual units. -/
theorem row_stride (root pitch expert row units block bytes : Nat) :
    root + expert * pitch + row * (units * bytes) + block * bytes =
    root + expert * pitch + (row * units + block) * bytes := by
  rw [Nat.add_mul, Nat.mul_assoc row, Nat.add_assoc (root + expert * pitch)]

/- Disjoint scalar lanes inside a physical byte are injective in their
   (byte, bit) address. -/
theorem separate (i j width count : Nat) (hw : 0 < width)
    (h : i / count = j / count) (hs : i % count * width = j % count * width) :
    i = j := by
  have hm := Nat.eq_of_mul_eq_mul_right hw hs
  calc
    i = i % count + count * (i / count) := (Nat.mod_add_div _ _).symm
    _ = j % count + count * (j / count) := by rw [h, hm]
    _ = j := Nat.mod_add_div _ _

end Fields
#print axioms Fields.axis_roundtrip
#print axioms Fields.packed_address
#print axioms Fields.field_value
#print axioms Fields.row_stride
#print axioms Fields.separate
