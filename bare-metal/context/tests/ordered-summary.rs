// Differential of the production fold against unsplit, ordered transport.
mod reuse {
    pub struct Scores {
        pub count: usize,
        pub winner: usize,
        pub digest: [u8; 32],
    }
}
#[allow(dead_code)]
mod selection {
    include!("../.local/system/rank.rs");
    include!("../.local/system/winner.rs");
}
fn ticks() -> u64 {
    0
}
include!(env!("PRISM_SUMMARY"));

fn trial(parts: &[&[f32]]) {
    let mut result = OrderedSummary::new();
    let mut all = Vec::new();
    for part in parts {
        result.extend(all.len(), part);
        all.extend_from_slice(part);
    }
    let i = (1..all.len()).fold(0, |m, i| if all[i] > all[m] { i } else { m });
    let wire = all.iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<_>>();
    let (out, _) = result.finish(all.len());
    assert_eq!(
        (out.count, out.winner, out.digest),
        (all.len(), i, *blake3::hash(&wire).as_bytes())
    );
}

fn main() {
    let basis = [
        f32::MIN,
        -0.0,
        0.0,
        f32::from_bits(1),
        f32::MAX,
        f32::MAX,
        -1.0,
    ];
    let mut trials = 0;
    for len in 1..=basis.len() {
        for cuts in 0..(1usize << (len - 1)) {
            let mut starts = 0;
            let mut parts = Vec::new();
            for edge in 1..=len {
                if edge == len || cuts & (1 << (edge - 1)) != 0 {
                    parts.push(&basis[starts..edge]);
                    starts = edge;
                }
            }
            trial(&parts);
            trials += 1;
        }
    }
    let quantum = observation_extent(usize::MAX);
    assert_eq!(quantum, blake3::CHUNK_LEN / size_of::<f32>());
    let long = basis
        .into_iter()
        .cycle()
        .take(quantum * 2 + 1)
        .collect::<Vec<_>>();
    for cut in 1..long.len() {
        assert_eq!(observation_extent(cut), cut.min(quantum));
        trial(&[&long[..cut], &long[cut..]]);
        trials += 1;
    }
    std::panic::set_hook(Box::new(|_| {}));
    let mut refused = 0;
    let mut reject = |f: fn(&mut OrderedSummary)| {
        assert!(std::panic::catch_unwind(|| f(&mut OrderedSummary::new())).is_err());
        refused += 1;
    };
    reject(|x| x.extend(0, &[]));
    reject(|x| x.extend(1, &[0.]));
    reject(|x| {
        x.extend(0, &[0.]);
        x.extend(0, &[1.])
    });
    reject(|x| {
        x.extend(0, &[0.]);
        std::mem::replace(x, OrderedSummary::new()).finish(2);
    });
    reject(|x| x.extend(0, &[f32::NAN]));
    reject(|x| x.extend(0, &[0., f32::NEG_INFINITY]));
    reject(|x| x.extend(0, &[f32::INFINITY]));
    println!(
        "{{\"scalarBytes\":{},\"chunkBytes\":{},\"trials\":{},\"refused\":{}}}",
        size_of::<f32>(),
        blake3::CHUNK_LEN,
        trials,
        refused
    );
}
