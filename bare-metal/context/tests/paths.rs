extern crate alloc;
#[path = "../src/paths.rs"]
mod paths;
use paths::{Paths, ROOT};
fn resolve<T>(p: &mut Paths<T>, ids: &[usize], req: usize) -> (usize, paths::Prefix) {
    let edge = p.resolve(ids, req, 0);
    (edge.matched, edge.tip)
}

#[test]
fn same_token_under_different_parents_never_aliases() {
    let mut p = Paths::default();
    let a = p.publish(ROOT, 4, 10, None, 7, 1);
    let b = p.publish(ROOT, 5, 20, None, 7, 2);
    let x = p.publish(a, 3, 11, Some(vec![1.]), 9, 3);
    let y = p.publish(b, 3, 21, Some(vec![2.]), 9, 4);
    assert_ne!(x, y);
    assert_eq!(resolve(&mut p, &[4, 3], 5), (2, x));
    assert_eq!(resolve(&mut p, &[5, 3], 6), (2, y));
    assert_eq!(p.get(a, 3).unwrap().state, 11);
    assert_eq!(p.get(b, 3).unwrap().state, 21);
    assert_eq!(resolve(&mut p, &[4, 6, 3], 7), (1, a));
}

#[test]
fn an_interior_transition_is_not_a_terminal_readout() {
    let mut p = Paths::default();
    let a = p.publish(ROOT, 4, (), None, 7, 1);
    let b = p.publish(a, 3, (), None, 9, 1);
    assert_eq!(resolve(&mut p, &[4, 3], 2), (1, a));
    assert_eq!(resolve(&mut p, &[4, 3, 2], 3), (2, b));
    let fields = vec![
        -0.0,
        f32::from_bits(1),
        f32::from_bits(1.0f32.to_bits() + 1),
    ];
    assert_eq!(p.publish(a, 3, (), Some(fields.clone()), 9, 3), b);
    assert_eq!(resolve(&mut p, &[4, 3], 4), (2, b));
    assert_eq!(p.bytes, 16);
    assert_eq!(p.len(), 2);
    let bits = |v: &[f32]| v.iter().map(|x| x.to_bits()).collect::<Vec<_>>();
    assert_eq!(
        bits(p.get(a, 3).unwrap().readout.as_ref().unwrap()),
        bits(&fields)
    );
}

#[test]
#[should_panic]
fn same_path_cannot_change_a_sign_bit() {
    let mut p = Paths::default();
    p.publish(ROOT, 4, (), Some(vec![0.]), 1, 1);
    p.publish(ROOT, 4, (), Some(vec![-0.]), 1, 2);
}

#[test]
fn pressure_preserves_pinned_ancestors_and_retires_old_leaves() {
    for budget in 0..=40 {
        let mut p = Paths::default();
        let a = p.publish(ROOT, 4, (), None, 10, 1);
        let b = p.publish(a, 3, (), Some(vec![1.]), 10, 1);
        let old = p.publish(b, 2, (), Some(vec![2.]), 10, 1);
        assert_eq!(resolve(&mut p, &[4, 1], 2), (1, a));
        let d = p.publish(a, 1, (), Some(vec![3.]), 10, 2);
        p.prune(budget, Some(2));
        assert_eq!(p.get(ROOT, 4).unwrap().id, a);
        assert_eq!(p.get(a, 1).unwrap().id, d);
        assert_eq!(p.get(a, 3).is_some(), budget >= 30);
        assert_eq!(p.get(b, 2).is_some(), budget >= 40);
        p.trim(budget);
        assert_eq!(p.len(), budget / 10);
        assert!(p.bytes <= budget);
        assert_eq!(p.get(ROOT, 4).is_some(), budget >= 10);
        p.trim(0);
        assert_eq!(resolve(&mut p, &[4, 3, 2], 3), (0, ROOT));
        let new = p.publish(ROOT, 4, (), None, 10, 3);
        assert_ne!(new, old);
        assert!(p.get(new, 3).is_none());
    }
}

#[test]
fn generated_edge_requires_exact_parent_and_observation() {
    let mut p = Paths::default();
    let a = p.publish(ROOT, 7, (), None, 10, 1);
    let b = p.publish(a, 8, (), Some(vec![2.0]), 10, 1);
    assert!(p.terminal(ROOT, 7, 2).is_none());
    assert!(p.terminal(ROOT, 8, 2).is_none());
    assert!(p.terminal(a, 9, 2).is_none());
    assert_eq!(resolve(&mut p, &[7, 8], 2), (2, b));
    let (id, activation) = p.terminal(a, 8, 2).unwrap();
    assert_eq!(id, b);
    assert_eq!(activation, &[2.0]);
    p.prune(0, Some(2));
    assert_eq!(p.len(), 2);
}

#[test]
fn resolution_carries_live_boundary_and_terminal_observation() {
    let mut p = Paths::default();
    let mut ids = vec![ROOT];
    let tokens = (0..4096).collect::<Vec<_>>();
    for &token in &tokens {
        ids.push(p.publish(
            *ids.last().unwrap(),
            token,
            token,
            Some(vec![token as f32]),
            1,
            1,
        ));
    }
    for (i, n) in [0, 1, 127, 4095, 4096].into_iter().enumerate() {
        let r = p.resolve(&tokens, i + 2, n);
        assert_eq!(r.matched, tokens.len());
        assert_eq!(r.tip, *ids.last().unwrap());
        assert_eq!(r.live, ids[n]);
        assert_eq!(r.readout.unwrap(), &[4095.]);
    }
    p.prune(0, Some(6));
    assert_eq!(p.len(), tokens.len());
    p.trim(1);
    assert_eq!(p.len(), 1);
    assert_eq!(p.get(ROOT, 0).unwrap().id, ids[1]);
    let r = p.resolve(&tokens, 7, 1);
    assert_eq!(
        (r.matched, r.live, r.tip, r.readout),
        (1, ids[1], ids[1], None)
    );
}

#[test]
fn repeated_touches_replace_the_old_retirement_order() {
    let mut p = Paths::default();
    for t in 0..128 {
        p.publish(ROOT, t, t, Some(vec![t as f32]), 1, 1);
    }
    for t in 0..128 {
        p.resolve(&[t], 2 + t, 0);
    }
    for t in 0..128 {
        p.trim(127 - t);
        assert!(p.get(ROOT, t).is_none());
        assert_eq!(p.bytes, 127 - t);
    }
}
