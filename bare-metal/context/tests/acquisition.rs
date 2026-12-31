struct Costs {
    singles: u64,
    single_ticks: u128,
    runs: u64,
    run_pages: u64,
    run_ticks: u128,
}
fn main() {
    let mut trials = 0;
    let mut changed = 0;
    // One paired sample. Restore costs seven ticks. The difference between
    // two separate reads and the pair gives the exact issue saving.
    for run_ticks in 7..=14 {
        let costs = Costs {
            singles: 1,
            single_ticks: 7,
            runs: 1,
            run_pages: 2,
            run_ticks,
        };
        for n in 1..=64usize {
            for cap in 1..=n {
                for held in 0..=cap {
                    let best = |other: usize| {
                        (held.max(1)..=cap)
                            .min_by_key(|&w| {
                                let d = if w == 1 { 0 } else { w - held };
                                let issued =
                                    (0..n).step_by(w).count() + (0..other).step_by(w).count();
                                (7 * d + (14 - run_ticks as usize) * issued, d, issued, w)
                            })
                            .unwrap()
                    };
                    let actual = costs.width(n, held, cap);
                    assert_eq!(actual, best(cap));
                    changed += usize::from(actual != best(0));
                    trials += 1;
                }
            }
        }
    }
    assert!(changed > 0);
    println!("Verified {trials} shared acquisition minima with {changed} changes");
}
