// Exercise the emitted selector against the exact upstream program in the
// same dependency closure, including exceptional binary32 encodings.
use verdant_tensor::TensorComputeError;
mod ranking;
#[path="ranking-original.rs"]
mod original;
use std::hint::black_box;
use std::time::Instant;
fn main() {
    let mut cases=0;
    let mut seed=1u32;
    let mut next=|| {seed ^= seed<<13; seed ^= seed>>17; seed ^= seed<<5; seed};
    let special=[-0.,0.,-1.,1.,f32::INFINITY,f32::NEG_INFINITY,f32::NAN,
        f32::from_bits(0xff800001),f32::MIN,f32::MAX,f32::from_bits(1)];
    for width in 0..=special.len()*2 {
        let mut x=vec![0.;width];
        for count in 0..=width+1 {
            for direction in [false,true] {
                let expected=original::RowRankingF32::new(width,count,direction);
                let actual=ranking::RowRankingF32::new(width,count,direction);
                assert_eq!(actual.is_ok(),count<=width);
                assert_eq!(actual.is_ok(),expected.is_ok());
                if let (Ok(mut a),Ok(mut b))=(expected,actual) {
                    assert!(b.select(&vec![0.;width+1]).is_err());
                    for offset in 0..=special.len() {
                        for (j,v) in x.iter_mut().enumerate() {
                            *v=if offset==special.len(){f32::from_bits(next())}else{special[(offset+j)%special.len()]};
                        }
                        assert_eq!(a.select(&x).unwrap(),b.select(&x).unwrap());
                        cases+=1;
                    }
                }
            }
        }
    }
    eprintln!("{cases} ordered rows matched");
    for dim in std::env::args().skip(1) {
        let (n,k)=dim.split_once('/').unwrap();
        let n:usize=n.parse().unwrap();
        let k:usize=k.parse().unwrap();
        let mut a=original::RowRankingF32::new(n,k,true).unwrap();
        let mut b=ranking::RowRankingF32::new(n,k,true).unwrap();
        let rows:Vec<Vec<_>>=(0..(1usize<<20).div_ceil(n)).map(|_|(0..n).map(|_|f32::from_bits(next())).collect()).collect();
        for row in &rows {assert_eq!(a.select(row).unwrap(),b.select(row).unwrap());}
        let mut ns=Vec::new();
        for candidate in [false,true,true,false] {
            let start=Instant::now();
            for row in &rows {
                black_box(if candidate{b.select(row)}else{a.select(row)}.unwrap());
            }
            ns.push(start.elapsed().as_nanos());
        }
        println!("{n}/{k} {ns:?}");
    }
}
