// Exercise the emitted reader directly, including exact-power domains and
// skipped coordinates. The independent reference stores Option<usize>.
include!("../.local/system/coordinates.rs");

#[test]
fn exact_boundaries_and_resumption() {
    let mut bounds = vec![0,1,usize::MAX];
    for width in [u8::BITS,u16::BITS,u32::BITS] {
        if let Some(end) = 1usize.checked_shl(width) {
            bounds.extend([end-1,end,end+1]);
        }
    }
    for bound in bounds {
        let size = usize::BITS as usize;
        let mut store = Column::new(size,bound,size);
        let width = if bound==0 {0} else {((usize::BITS-bound.leading_zeros()) as usize).next_power_of_two().div_ceil(u8::BITS as usize)};
        assert_eq!(store.storage(),size*width);
        let mut expected = vec![None;size];
        if bound>0 {
            for (i,x) in expected.iter_mut().enumerate() {
                let value = if i%2==0 {bound-1} else {i%bound};
                store.set(i,value);
                *x=Some(value);
            }
        }
        for end in (0..=size).rev() {
            store.length(end);
            expected.truncate(end);
            store.length(size);
            expected.resize(size,None);
            assert_eq!(store.len(),size);
            assert_eq!(store.storage(),size*width);
            for (i,x) in expected.iter().enumerate() {
                assert_eq!(store.get(i),x.unwrap_or(usize::MAX));
            }
        }
    }
}

#[test]
fn asymmetric_domains_and_release() {
    for bits in [u8::BITS,u16::BITS] {
        let n=1usize<<bits;
        let (mut f,mut r)=incidence(n,n-1);
        assert_eq!(f.storage(),n*bits as usize/8);
        assert_eq!(r.storage(),(n-1)*bits as usize/4);
        assert_eq!(r.len(),0);
        r.descending(1,n-1);
        for i in 0..n-1 {
            f.set(n-1-i,i);
            assert_eq!(r.get(i),n-1-i);
        }
        for i in 1..n { assert_eq!(r.get(f.get(i)),i); }
        assert_eq!(f.get(0),usize::MAX);
        f.clear(0,n);
        assert!((0..n).all(|i| f.get(i)==usize::MAX));
        assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| f.set(0,n-1))).is_err());
        assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| f.set(0,usize::MAX))).is_err());
        assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| r.length(n))).is_err());
    }
}

#[test]
fn access_requires_both_bindings_and_live_grant() {
    // Exhaust both partial functions on a two-element domain, each
    // possible live prefix, and each inverse publication boundary.
    let n=2usize;
    for mut bits in 0..(n+1).pow((2*n) as u32) {
        let mut cells=vec![None;2*n];
        for value in &mut cells {
            *value=(bits%(n+1)).checked_sub(1);
            bits/=n+1;
        }
        for published in 0..=n {
            let (mut f,mut r)=incidence(n,n);
            r.length(published);
            for i in 0..n {
                if let Some(x)=cells[i]{ f.set(i,x); }
                if i<published {
                    if let Some(x)=cells[i+n]{ r.set(i,x); }
                }
            }
            for live in 0..=n {
                for i in 0..n {
                    let wanted=cells[i].filter(|&s|s<live&&s<published&&cells[n+s]==Some(i));
                    assert_eq!(f.resolve(i,&r,live),wanted);
                }
            }
        }
    }
}
