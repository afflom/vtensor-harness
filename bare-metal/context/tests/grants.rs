// Independent oracle: enumerate all feasible first moves of the ordered
// partition. No division, guessed minimum, or formula from the compiler.
macro_rules! workload {
    ($name:ident, $a:expr, $b:expr) => {
        mod $name {
            const ADVANCE_WORKSPACE: usize = $a;
            const OBSERVE_WORKSPACE: usize = $b;
            include!("../.local/system/grants.rs");

            #[test]
            fn ordered_covers() {
                assert_eq!(initial_extent(true, $a, $b), Ok($a * $b));
                assert_eq!(initial_extent(false, usize::MAX, usize::MAX), Ok(0));
                assert!(initial_extent(true, usize::MAX, 2).is_err());
                for available in 0..=32 {
                    for transfer in 0..=5 {
                        for scores in 0..=8 {
                            let mut possible = vec![true];
                            for n in 1..=16 {
                                let best = (1..=n).rev().find(|&k| {
                                    let rate = if k == n {
                                        OBSERVE_WORKSPACE
                                    } else {
                                        ADVANCE_WORKSPACE
                                    };
                                    transfer + k * rate <= available && possible[n - k]
                                });
                                possible.push(best.is_some());
                                let prediction = transfer + scores <= available;
                                for limit in 0..=3 {
                                    let result = cover(n, limit, available, transfer, scores);
                                    assert_eq!(
                                        result.is_ok(),
                                        limit > 0 && prediction && best.is_some()
                                    );
                                    if let Ok(g) = result {
                                        assert_eq!(g.held, 0);
                                        assert_eq!(Some(g.width(n)), best);
                                        let mut pending = n;
                                        while pending > 0 {
                                            let chosen = g.width(pending);
                                            assert!(chosen > 0 && chosen <= pending);
                                            pending -= chosen;
                                            assert!(possible[pending]);
                                        }
                                    }
                                }
                            }
                            for limit in 0..=3 {
                                let result = cover(0, limit, available, transfer, scores);
                                assert_eq!(
                                    result.is_ok(),
                                    limit > 0
                                        && transfer + scores <= available
                                        && (limit == 1 || possible[1])
                                );
                            }
                        }
                    }
                }
                assert!(cover(1, 1, usize::MAX, usize::MAX, 1).is_err());
                assert!(cover(usize::MAX, 1, usize::MAX, 0, 0).is_ok());
            }
        }
    };
}
workload!(expensive_terminal, 2, 5);
workload!(expensive_transition, 5, 2);
workload!(shared, 3, 3);
workload!(free_transition, 0, 3);
workload!(free_terminal, 2, 0);
workload!(fixed_only, 0, 0);

// Interpret emitted source against an independent recorder. Deliberately
// vary the axes separately, including zero-length past and grouped writes.
mod effects {
    #![allow(dead_code)]
    const ADVANCE_WORKSPACE: usize = 0;
    const OBSERVE_WORKSPACE: usize = 0;
    include!("../.local/system/grants.rs");

    #[derive(Debug, PartialEq)]
    enum Call { Shift(usize, usize), Append(usize, usize), Pool(usize, usize) }
    use Call::*;
    #[derive(Default)]
    struct Recorder(Vec<Call>);
    impl Recorder {
        fn window(&mut self, past: usize, width: usize) -> Option<()> {
            self.0.push(Shift(past, width));
            Some(())
        }
        fn groups(&mut self, period: usize, width: usize) -> Option<()> {
            self.0.push(Append(period, width));
            Some(())
        }
        fn index(&mut self, period: usize, width: usize) -> Option<()> {
            self.0.push(Pool(period, width));
            Some(())
        }
    }
    // Bind the emitted provider ABI to an independent small geometry.
    const EMBEDDING_KERNEL: usize = 3;
    const EMBEDDING_NGRAM: usize = 5;
    const H: usize = 7;
    const STREAMS: usize = 2;
    const KERNEL: usize = 1;
    const GROUPS: usize = 3;
    const D: usize = 4;
    const INNER: usize = 20;
    const ROW: usize = 32;
    const ATTENTION_IDX: usize = 13;

    type V = Vec<f32>;
    type Address = (usize, [u8;32]);
    #[allow(non_camel_case_types)]
    type f16 = u16; // layout only
    const STAGES: &[(usize, bool, bool)] = &[(0,true,true), (1,false,false), (2,false,false)];
    const COMPRESSION: &[usize] = &[0,0,3];
    const ATTENTION_TOP: usize = 7;
    mod selection {
        pub fn retained(group: usize, top: usize) -> usize { top / group }
    }
    mod platform {
        pub fn charge(bytes: usize) -> Option<usize> { bytes.checked_next_multiple_of(32) }
    }
    include!(env!("GROWTH"));

    // Materialize the *set* of group and window coordinates, using
    // neither ceiling division nor the compiler's accumulation formula.
    #[test]
    fn successor_growth_matches_enumerated_owners() {
        use std::collections::BTreeSet;
        fn bytes<T>(n: usize) -> usize {
            (n * size_of::<T>()).div_ceil(32)*32
        }
        for live in 0..=10 {
            for prior in live..=10 {
                for n in 0..=10 {
                    for limit in 1..=4 {
                        let mut expect = 0;
                        let end = prior + n + usize::from(limit>1);
                        if n>0 || limit>1 {
                            expect += bytes::<usize>(end-live);
                            for (lag,width) in [((EMBEDDING_KERNEL-1)*EMBEDDING_NGRAM,H*STREAMS),
                                                (KERNEL-1,2*(GROUPS*D+INNER))] {
                                let mut rows = Vec::new();
                                for i in live..prior+n+limit-1 {
                                    if rows.len()>lag { rows.remove(0); }
                                    rows.push(i);
                                }
                                expect += rows.len()*bytes::<f32>(width)+bytes::<V>(rows.len());
                            }
                            for &compression in &COMPRESSION[1..] {
                                let period = compression.max(1);
                                let mut blocks = BTreeSet::new();
                                let mut indices = Vec::new();
                                for i in live..end {
                                    if i%period==0 { blocks.insert(i); }
                                    if compression>0 && (i+1)%period==0 { indices.push(i); }
                                }
                                expect += bytes::<Option<Address>>(blocks.len());
                                if compression>0 {
                                    while (blocks.len()-usize::from(!blocks.is_empty()))*period>ATTENTION_TOP {
                                        blocks.pop_first();
                                    }
                                    expect += (indices.len()+1)*bytes::<f32>(ATTENTION_IDX)+bytes::<V>(indices.len());
                                }
                                expect += blocks.len()*bytes::<f16>(period*ROW);
                            }
                        }
                        assert_eq!(growth(live, prior, n, limit), Some(expect));
                    }
                }
            }
        }
        assert_eq!(growth(0, usize::MAX, 1, 1), None);
        assert_eq!(growth(0, 0, usize::MAX, 1), None);
        assert_eq!(growth(0, 0, 1, 0), None);
    }

    fn record(condition: bool, kind: bool, group: usize) -> Option<Vec<Call>> {
        let mut observer = Recorder::default();
        successor_charges!(observer, condition, kind, group);
        Some(observer.0)
    }
    #[test]
    fn successor_calls_match_storage_views() {
        for group in [0, 1, 3, usize::MAX] {
            for condition in [false, true] {
                for kind in [false, true] {
                    let mut expected = Vec::new();
                    if condition {
                        expected.push(Shift((EMBEDDING_KERNEL-1)*EMBEDDING_NGRAM, H*STREAMS));
                    }
                    if kind {
                        // Both the convolved row and separated gate own
                        // coordinates of the original projection.
                        let width = 2*GROUPS*D + INNER;
                        expected.push(Shift(KERNEL-1, width + INNER));
                    } else {
                        expected.extend([Append(group, ROW), Pool(group, ATTENTION_IDX)]);
                    }
                    assert_eq!(record(condition, kind, group), Some(expected));
                }
            }
        }
    }
}
