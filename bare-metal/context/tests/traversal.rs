{
    for n in [1, 2, 3, 29] {
        let weights = [u16::MAX, 73, 9, 42, 1000];
        for count in 0..=weights.len() {
            let input: Vec<Vec<_>> = (0..n).map(|i| {
                (0..count).map(|k| (i * i + k) as u16).collect()
            }).collect();
            let views: Vec<_> = input.iter().map(Vec::as_slice).collect();
            let plan = RowPlan::bind(&views, count);
            let local = borrowed.get(n - 1).copied() == Some(true);
            assert_eq!(plan.workspace(), if local { 0 } else { n });
            let mut scratch = vec![u16::MAX; plan.workspace()];
            let units = &weights[..count];
            for reversed in [false, true] {
                let mut row = units.to_vec();
                if reversed { row.reverse(); }
                let bytes: Vec<u8> = row.iter().flat_map(|x| x.to_le_bytes()).collect();
                let mut out = vec![None; n];
                READS.set(0);
                plan.execute::<Observation>(&bytes, &mut scratch, |i, value| {
                    assert_eq!(READS.get(), count);
                    assert!(out[i].replace(value).is_none());
                });
                assert_eq!(READS.get(), count);
                for (i, x) in views.iter().enumerate() {
                    // Expand the recurrence in closed form. Each prior
                    // contribution rotates once per subsequent unit.
                    let y = (0..count).fold(0u16, |a,k| {
                        a ^ row[k].wrapping_mul(x[k]).rotate_left((count-k-1) as u32)
                    });
                    assert_eq!(out[i], Some(f32::from(!y)));
                }
                READS.set(0);
                let mut published = false;
                let mut invalid = bytes.clone();
                invalid.push(0);
                let mut excess = vec![0; plan.workspace()+1];
                for (data,work) in [(&invalid, &mut scratch), (&bytes, &mut excess)] {
                    assert!(catch_unwind(AssertUnwindSafe(|| {
                        plan.execute::<Observation>(data,work,|_,_| published=true)
                    })).is_err());
                }
                assert!(!published && READS.get()==0);
            }
            let mut ragged = views.clone();
            ragged[n-1] = &weights[..];
            if count != weights.len() {
                assert!(catch_unwind(|| RowPlan::bind(&ragged,count)).is_err());
            }
        }
    }
}
