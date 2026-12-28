#![no_std]
#[cfg(test)]
extern crate std;
mod rows;
mod packing;
include!("ports.rs");

use rows::{LANES,PARTS,Q8_WIDTH,Q8_BYTES};
pub const GROUP_BYTES:usize=core::mem::size_of::<f32>()+LANES+core::mem::size_of::<[i16;PARTS]>();

// Keep the actual monomorphizations in the embedded build. A host supplies
// its admitted binary16 conversion independently of the packet algebra.
#[no_mangle]
pub fn grouped(x:&[f32;LANES],out:&mut [u8;GROUP_BYTES])->Option<()> {
    affinefour::<LANES,PARTS>(x,out)
}
#[no_mangle]
pub fn symmetric_codes(x:&[f32;Q8_WIDTH],out:&mut [u8;Q8_BYTES],store:fn(f32)->Option<u16>)->Option<()> {
    symmetric(x,out,store)
}
#[no_mangle]
pub fn wide(x:&[f32],out:&mut [u8])->Option<()> { plain(x,out) }
#[no_mangle]
pub fn narrowed(x:&[f32],out:&mut [u8])->Option<()> { bfloat(x,out) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_half_step_in_signed_byte_domain() {
        for sign in [-1.0_f32,1.0] {
            for i in -i8::MAX..i8::MAX {
                let half=i as f32+0.5;
                let mut x=[half;LANES];
                let max=sign*i8::MAX as f32;
                x[0]=max;
                x[1]=-max;
                let mut out=[0;GROUP_BYTES];
                grouped(&x,&mut out).unwrap();
                let (scale,body)=out.split_at(core::mem::size_of::<f32>());
                assert_eq!(scale,(-sign).to_le_bytes());
                let (codes,sums)=body.split_at(LANES);
                for (&code,lane) in codes.iter().zip(x) {
                    assert_eq!(code as i8,(-sign*lane).round_ties_even() as i8);
                }
                for (part,sum) in codes.chunks_exact(LANES/PARTS).zip(sums.as_chunks::<2>().0) {
                    assert_eq!(i16::from_le_bytes(*sum),part.iter().map(|&x|i16::from(x as i8)).sum());
                }
                let mut q=[0;Q8_BYTES];
                symmetric_codes(x.first_chunk().unwrap(),&mut q,|scale|{
                    assert_eq!(scale,1.0);
                    Some(0x3c00) // binary16 one
                }).unwrap();
                for (&code,&lane) in q[core::mem::size_of::<u16>()..].iter().zip(&x) {
                    assert_eq!(code as i8,lane.round() as i8);
                }
            }
        }
    }

    #[test]
    fn explicit_storage_and_invalid_domains() {
        let mut out=[u8::MAX;GROUP_BYTES];
        grouped(&[-0.0;LANES],&mut out).unwrap();
        assert_eq!(out,[0;GROUP_BYTES]);
        for v in [f32::INFINITY,f32::NAN,f32::NEG_INFINITY] {
            assert!(grouped(&[v;LANES],&mut out).is_none());
            assert!(symmetric_codes(&[v;Q8_WIDTH],&mut [0;Q8_BYTES],|_|Some(0)).is_none());
        }
        assert!(symmetric_codes(&[1.0;Q8_WIDTH],&mut [0;Q8_BYTES],|_|None).is_none());
        assert!(grouped(&[f32::from_bits(1);LANES],&mut out).is_none());
        let mut bytes=[0;core::mem::size_of::<f32>()];
        wide(&[-0.0],&mut bytes).unwrap();
        assert_eq!(bytes,(-0.0_f32).to_le_bytes());
        for upper in u16::MIN..=u16::MAX {
            let value=f32::from_bits((u32::from(upper)<<u16::BITS)|(1<<(u16::BITS-1)));
            let expected=f32::from_bits((u32::from(upper)+u32::from(upper&1))<<u16::BITS);
            let result=narrowed(&[value],&mut bytes);
            if value.is_finite()&&expected.is_finite() {
                result.unwrap();
                assert_eq!(bytes,expected.to_le_bytes());
            }else{assert!(result.is_none());}
        }
    }
}
