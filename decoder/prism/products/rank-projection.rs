//! An immutable signed-rank view of the admitted expert grid. Inputs use
//! the same grouped activation packet and ordered output as project_into.
#![allow(dead_code, unused_attributes)]
#[path = "disclosed.rs"]
mod rows;
mod ranks;
use super::{disjoint,span,Kind,WORD};
use rows::{symbols::Block,Grid,LANES,PARTS};

#[repr(C)]
struct Activation {
    scale: f32,
    codes: [i8; LANES],
    sums: [i16; PARTS],
}
const _: () = assert!(size_of::<Activation>() == size_of::<super::Group>() &&
    align_of::<Activation>() == WORD && align_of::<Block>() == WORD);

fn grid(tag: i32) -> Option<Grid> {
    Some(match Kind::parse(tag)? {
        Kind::Expert(super::Grid::Indexed) => Grid::Indexed,
        Kind::Expert(super::Grid::Explicit) => Grid::Explicit,
        _ => return None,
    })
}

#[no_mangle]
pub extern "C" fn rank_stride(tag: i32, width: usize) -> usize {
    if grid(tag).is_none() || !width.is_multiple_of(LANES) {return 0;}
    (width/LANES).checked_mul(size_of::<Block>()).unwrap_or(0)
}

// raw == 0 consumes an already completed view. A publishing call writes
// every block before returning, without exposing a partial result.
#[no_mangle]
pub extern "C" fn rank_into(tag:i32,width:usize,raw:usize,rank:usize,
                            count:usize,packet:usize,out:usize) {
    let g=grid(tag).unwrap();
    let step=rank_stride(tag,width);
    let (stride,input)=Kind::parse(tag).unwrap().sizes(width).unwrap();
    let r=span(rank,count.checked_mul(step).unwrap());
    let x=span(packet,input);
    let y=span(out,count.checked_mul(WORD).unwrap());
    assert!(rank.is_multiple_of(WORD) && packet.is_multiple_of(WORD) && out.is_multiple_of(WORD));
    assert!(disjoint(&r,&x) && disjoint(&r,&y) && disjoint(&x,&y));
    if raw!=0 {
        let w=span(raw,count.checked_mul(stride).unwrap());
        assert!(disjoint(&w,&r) && disjoint(&w,&y));
    }
    // SAFETY: every span is in bounds and all writable ranges are
    // disjoint. A single synchronous caller owns these rows until return.
    let inputs=[packet as *const Activation];
    for i in 0..count {
        let source=if raw==0 {core::ptr::null()} else {(raw+i*stride) as *const u8};
        unsafe {
            ranks::prism_rank_row(width,g.bytes(),source,(rank+i*step) as *mut Block,
                inputs.as_ptr(),size_of::<Activation>(),1,(out+i*WORD) as *mut f32,1);
        }
    }
}
