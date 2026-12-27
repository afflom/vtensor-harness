#![allow(dead_code)]
mod ops;
mod projected;
mod revised;

fn compare(a: &[f32], b: &[f32]) {
    let expected = ops::contract(a, b).map(f32::to_bits);
    assert_eq!(projected::contract(a, b).map(f32::to_bits), expected);
    assert_eq!(revised::contract(a, b).map(f32::to_bits), expected);
    if let Some(words) = b
        .iter()
        .copied()
        .map(revised::radix::Factor::new)
        .collect::<Option<Vec<_>>>()
    {
        assert_eq!(
            revised::radix::reduce(a, &words, Some).map(f32::to_bits),
            expected
        );
    }
}
fn next(seed: &mut u32) -> u32 {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 17;
    *seed ^= *seed << 5;
    *seed
}
fn main() {
    let mut seed = 1;
    let min = f32::from_bits(1);
    let edge = [
        0.,
        -0.,
        min,
        -min,
        0.5,
        -0.5,
        1.,
        -1.,
        f32::MIN_POSITIVE,
        f32::MAX,
        f32::MIN,
        f32::EPSILON,
        f32::INFINITY,
        f32::NEG_INFINITY,
        f32::NAN,
    ];
    compare(&[], &[]);
    compare(&[1.], &[]);
    for &x in &edge {
        for &y in &edge {
            compare(&[x], &[y]);
            compare(&[x, -x, min], &[y, y, 1.]);
        }
    }
    for sign in [-1., 1.] {
        for base in [1., 1. + f32::EPSILON] {
            for tail in [-min, 0., min] {
                compare(&[base, f32::EPSILON, tail], &[sign, 0.5 * sign, sign]);
            }
        }
    }
    // Maximal significands shifted to the last bit of a bin. Collapse
    // after crossing the safe carry span, with a nonzero low-order tail.
    let x = f32::from_bits(((u64::BITS + 1) << 23) - 1);
    let y = f32::from_bits((2 << 23) - 1);
    for n in [
        u16::MAX as usize,
        usize::from(u16::MAX) + 2,
        2 * usize::from(u16::MAX) + 1,
    ] {
        for w in [x, f32::MAX] {
            let mut a = vec![w; n];
            let mut b = vec![if w == x { y } else { f32::MAX }; n];
            compare(&a, &b);
            a.extend(vec![-w; n]);
            b.extend_from_within(..);
            a.push(-min);
            b.push(1.);
            compare(&a, &b);
        }
    }
    let random = 1 << 14;
    for i in 0..random {
        let n = (next(&mut seed) as usize % 257) + 1;
        let mut sample = || {
            (0..n)
                .map(|_| {
                    let raw = next(&mut seed);
                    if i % 2 == 0 {
                        f32::from_bits(raw)
                    } else {
                        (raw as i32 as f32) / (i32::MAX as f32)
                    }
                })
                .collect::<Vec<_>>()
        };
        compare(&sample(), &sample());
    }
    let mut checked = 0usize;
    for n in [1, 3, 16, 127, 128, 129] {
        let mut vector = |len| {
            (0..len)
                .map(|_| (next(&mut seed) as i32 as f32) / (i32::MAX as f32))
                .collect::<Vec<_>>()
        };
        let mut prior = vector(n * n);
        let mut after = prior.clone();
        let mut scratch = vec![0.; n];
        let mut words = vec![revised::radix::Factor::default(); n + n];
        for step in 0..32 {
            let key = vector(n);
            let q = vector(n);
            let value = vector(n);
            let log_decay = vec![-0.1; if step % 2 == 0 { 1 } else { n }];
            let gain = 1. / (n as f32);
            let mut left = vec![0.; n];
            let mut right = left.clone();
            let project = step % 3 != 0;
            projected::delta(
                projected::Delta {
                    key: &key,
                    value: &value,
                    log_decay: &log_decay,
                    gain,
                },
                &mut prior,
                &mut scratch,
                project.then_some((&q, &mut left)),
            )
            .unwrap();
            let input = || revised::Delta {
                key: &key,
                value: &value,
                log_decay: &log_decay,
                gain,
            };
            let used = if project { words.len() } else { n };
            assert!(revised::delta(
                input(),
                &mut after,
                &mut scratch,
                &mut words[..used - 1],
                project.then_some((&q, &mut right))
            )
            .is_none());
            revised::delta(
                input(),
                &mut after,
                &mut scratch,
                &mut words[..used],
                project.then_some((&q, &mut right)),
            )
            .unwrap();
            for (&a, &b) in prior.iter().chain(&left).zip(after.iter().chain(&right)) {
                assert_eq!(a.to_bits(), b.to_bits());
            }
            checked += prior.len() + if project { left.len() } else { 0 };
        }
    }
    println!("{{\"randomContractions\":{random},\"stateAndScoreWords\":{checked}}}");
}
