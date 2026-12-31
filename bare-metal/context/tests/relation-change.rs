#![allow(dead_code, unused_imports)]
mod ops;
include!("heads.rs");
// Tagged coordinates distinguish port order independently of the
// production sigmoid and smooth functions tested by the SDK checks.
mod law {
    pub fn gain(x: f32) -> f32 {
        x
    }
    pub fn decay(x: f32, b: f32, a: f32) -> f32 {
        (x + b) * a
    }
}
fn main() {
    assert_eq!(
        control::<2>(&[3., 4., 5., 6.], &[1., 2.], &[2., 3.]),
        [(8., 5.), (18., 6.)]
    );
    let bank = [2., 4., 6., 8., 10., 12.];
    let (a, b) = bands(&bank, 3);
    assert_eq!(a, &bank[3..]);
    assert_eq!(b, &bank[..3]);
    for i in 0..17 {
        assert_eq!(grouped(&bank, i, 3, 2), &bank[i % 3 * 2..][..2]);
    }
    for initial in [true, false] {
        let prior = if initial { [0.; 4] } else { [2., 1., -4., 3.] };
        let mut state = if initial { [f32::NAN; 4] } else { prior };
        let key = [1., 2.];
        let value = [8., -2.];
        let mut rows = [0.; 2];
        let mut gate = [0.];
        let mut output = [0.; 2];
        let op = if initial {
            ops::initial_delta
        } else {
            ops::capture_delta
        };
        op(
            ops::Delta {
                key: &key,
                value: &value,
                gain: 0.5,
                log_decay: &[0.],
            },
            &mut state,
            &mut gate,
            Some((&key, &mut output)),
            Some(&mut rows),
        )
        .unwrap();
        let mut restored = prior;
        ops::apply(&mut restored, &key, &gate, &rows).unwrap();
        let mut expected = prior;
        for j in 0..2 {
            let c = (value[j] - (prior[j * 2] + 2. * prior[j * 2 + 1])) * 0.5;
            expected[j * 2] -= c;
            expected[j * 2 + 1] -= 2. * c;
            let y = (expected[j * 2] + 2. * expected[j * 2 + 1]) * (1.0 / 2.0f32.sqrt());
            assert_eq!(output[j].to_bits(), y.to_bits());
        }
        assert_eq!(state.map(f32::to_bits), expected.map(f32::to_bits));
        assert_eq!(restored.map(f32::to_bits), expected.map(f32::to_bits));
    }
}
