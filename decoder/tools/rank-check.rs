#![cfg_attr(target_arch="wasm32",no_std)]
use rank::{indexed,streamed,Order};

fn verify(scores:&[f32],expected:&[u32],out:&mut [u32],scratch:&mut [f32])->bool{
    let input=||scores.iter().enumerate().rev().map(|(i,&v)|(i as u32,v));
    if indexed(scores,out).is_none()||out!=expected{return false;}
    out.fill(u32::MAX);
    if streamed(input(),out,scratch,Order::Rank).is_none()||out!=expected{return false;}
    out.fill(u32::MAX);
    streamed(input(),out,scratch,Order::Causal).is_some()&&out.windows(2).all(|p|p[0]<p[1])
        &&expected.iter().all(|id|out.binary_search(id).is_ok())
}

#[cfg(target_arch="wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo)->!{core::arch::wasm32::unreachable()}

#[cfg(target_arch="wasm32")]
#[no_mangle]
pub unsafe extern "C" fn verify_fixture(ptr:*mut u32,n:usize,k:usize)->bool{
    // The comparison caller provides nonoverlapping aligned spans.
    use core::slice::{from_raw_parts,from_raw_parts_mut};
    let expected=ptr.add(n);
    let out=expected.add(k);
    verify(from_raw_parts(ptr.cast(),n),from_raw_parts(expected,k),
        from_raw_parts_mut(out,k),from_raw_parts_mut(out.add(k).cast(),k))
}

#[cfg(not(target_arch="wasm32"))]
fn main(){
    let file=std::env::args_os().nth(1).unwrap();
    let data=std::fs::read(file).unwrap();
    assert_eq!(data.len()%4,0);
    let mut words=data.chunks_exact(4).map(|b|u32::from_le_bytes(b.try_into().unwrap()));
    let mut cases=0;
    while let Some(n)=words.next(){
        let k=words.next().unwrap() as usize;
        let x:Vec<_>=words.by_ref().take(n as usize).map(f32::from_bits).collect();
        let expected:Vec<_>=words.by_ref().take(k).collect();
        assert_eq!(x.len(),n as usize);
        assert_eq!(expected.len(),k);
        assert!(verify(&x,&expected,&mut vec![0;k],&mut vec![0.0;k]));
        cases+=1;
    }
    assert!(cases>0);
    println!("{cases}");
}
