extern crate alloc;
#[path = "../src/demand.rs"]
mod demand;
use demand::*;
#[test]
fn partition_is_exact() {
    for n in 0..=7 {
        for mut k in 0usize..4usize.pow(n) {
            let labels: Vec<_> = (0..n)
                .map(|_| {
                    let a = k % 4;
                    k /= 4;
                    a
                })
                .collect();
            let p = Partition::new(labels.iter().copied());
            let reps: Vec<_> = p.owners.iter().map(|&i| labels[i]).collect();
            for (j, id) in reps.iter().enumerate() {
                assert_eq!(
                    p.multiplicity(j),
                    labels.iter().filter(|x| *x == id).count()
                );
            }
            let mut unique = reps.clone();
            unique.sort_unstable();
            unique.dedup();
            assert_eq!(unique.len(), reps.len());
            assert_eq!(p.expand(reps), labels);
        }
    }
}
#[test]
fn equality_preserves_all_bits() {
    let x = [[0.0], [-0.0], [f32::from_bits(1)], [0.0]];
    let p = Partition::new(x.iter().map(|a| Exact(a)));
    assert_eq!(p.owners, [0, 1, 2]);
    assert_eq!(p.expand(vec![0, 1, 2]), [0, 1, 2, 0]);
}
#[test]
fn no_rank_reassociation() {
    let choices = [
        vec![2, 0, 1],
        vec![1, 0, 2],
        vec![1, 2, 0],
        vec![2, 1, 0],
        vec![0, 1, 2],
        vec![0, 2, 1],
    ];
    for x in &choices {
        for y in &choices {
            for z in &choices {
                let input = [x.clone(), y.clone(), z.clone()];
                let mut claims = Claims::default();
                let out = Routes::new(&input, 3).apply(|id, uses| {
                    claims.claim(id);
                    uses.iter().map(|&(p, r)| (p, r, id)).collect()
                });
                assert_eq!(claims.len(), 3);
                for (i, row) in out.iter().enumerate() {
                    for (r, &v) in row.iter().enumerate() {
                        assert_eq!(v, (i, r, input[i][r]))
                    }
                }
            }
        }
    }
}
#[test]
#[should_panic(expected = "duplicate expert")]
fn bad_selection() {
    Routes::new(&[vec![2, 1, 2]], 3);
}
#[test]
#[should_panic(expected = "unknown expert")]
fn missing_expert() {
    Routes::new(&[vec![3]], 3);
}
#[test]
#[should_panic(expected = "incomplete contraction")]
fn no_empty_results() {
    Routes::new(&[vec![1]], 2).apply::<usize>(|_, _| vec![]);
}
#[test]
#[should_panic(expected = "duplicate coefficient stream")]
fn double_stream() {
    let mut a = Claims::default();
    a.claim(0);
    a.claim(0);
}

#[test]
fn share_partitions_without_aliasing_results() {
    let part = Partition::new([7, 3, 7, 1, 3]);
    assert_eq!(part.owners, [0, 1, 3]);
    let mut gate = part.expand(vec![vec![2], vec![5], vec![9]]);
    gate[0][0] += 1;
    assert_eq!(gate, [[3], [5], [2], [9], [5]]);
    assert_eq!(part.expand(vec![11, 13, 17]), [11, 13, 11, 17, 13]);
}

#[test]
fn only_confirmed_adjacent_ranges_share_transport() {
    assert_eq!(boundaries([]), []);
    assert_eq!(boundaries([(0, 1, 9)]), [10]);
    for left in 1..=4 {
        for middle in 1..=4 {
            for right in 1..=4 {
                for gap in 0..=2 {
                    for disk in 0..=1 {
                        let a = 1 + left;
                        let b = a + gap + middle;
                        let c = b + right;
                        let ends =
                            boundaries([(0, 1, left), (0, a + gap, middle), (disk, b, right)]);
                        let mid_end = if disk == 0 { c } else { b };
                        assert_eq!(ends, [if gap == 0 { mid_end } else { a }, mid_end, c]);
                    }
                }
            }
        }
    }
    assert_eq!(boundaries([(0, 10, 5), (0, 0, 10)]), [15, 10]);
}
#[test]
#[should_panic(expected = "operand overflow")]
fn invalid_extent_cannot_wrap_to_another_operand() {
    boundaries([(0, usize::MAX, 1), (0, 0, 1)]);
}
