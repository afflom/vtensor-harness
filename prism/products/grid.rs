//! Project only the Qwen four-lane alphabets from the locked Verdant model.
//! Resolve offsets through the emitted program, including indexed signs.
use verdant_grouped_affine::{run, Adt0::C7, Adt1::C10};
use verdant_tensor::linear::{CodebookEncoding::*, GGML_QUANTIZED_TABLES as TABLES};
fn main() {
    use std::io::{stdout, Write};
    let mut out = stdout().lock();
    for kind in [FourLaneIndexedSigns, FourLaneExplicitSigns] {
        let indexed = kind == FourLaneIndexedSigns;
        for upper in 0..=u64::from(!indexed) {
            for code in u8::MIN..=u8::MAX {
                let C10(base, indirect, _, 1, 0) =
                    run(C7(kind as u64, 0, code.into(), upper, 0, 0)).unwrap()
                else {
                    panic!("Unexpected grid response")
                };
                assert_eq!(indirect, indexed);
                let start = base as usize;
                out.write_all(&TABLES[start..start + size_of::<u32>()])
                    .unwrap();
            }
        }
    }
    // IQ3_XXS has one parity bit per sign byte.
    for selector in 0..=u8::MAX >> 1 {
        let C10(_, true, at, 1, 0) =
            run(C7(FourLaneIndexedSigns as u64, 0, 0, selector.into(), 0, 0)).unwrap()
        else {
            panic!("Unexpected sign response")
        };
        out.write_all(&[TABLES[at as usize]]).unwrap();
    }
}
