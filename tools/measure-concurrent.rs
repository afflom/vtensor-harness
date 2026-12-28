//! Replay multiple actual routed selections on distinct synthetic Q8
//! activations. File IO, authentication and fixture creation precede timing.
#![forbid(unsafe_code)]
use concurrent::{contract, Consumer};
use disclosed::{Activation, Expert, Grid, Matrix, LANES};
use std::{
    collections::BTreeMap,
    io::{self, Read},
    time::Instant,
};

fn main() {
    let mut args = std::env::args().skip(1);
    let width = args.next().unwrap().parse::<usize>().unwrap();
    let stride = args.next().unwrap().parse::<usize>().unwrap();
    let routes: Vec<Vec<usize>> = args
        .map(|route| route.split(',').map(|s| s.parse().unwrap()).collect())
        .collect();
    let mut data = Vec::new();
    io::stdin().read_to_end(&mut data).unwrap();
    assert_eq!(width % LANES, 0);
    assert_eq!(data.len() % stride, 0);
    let blocks = width / LANES;
    let formats: Vec<_> = [Grid::Indexed, Grid::Explicit]
        .into_iter()
        .filter(|g| stride % (blocks * g.bytes()) == 0)
        .collect();
    assert_eq!(formats.len(), 1);
    let grid = formats[0];
    let pitch = blocks * grid.bytes();
    let rows = stride / pitch;
    let codes: Vec<Vec<[i8; LANES]>> = routes
        .iter()
        .enumerate()
        .map(|(i, _)| {
            (0..blocks)
                .map(|k| {
                    core::array::from_fn(|j| {
                        (j as u8).rotate_left(k as u32).wrapping_add((k + i) as u8) as i8
                    })
                })
                .collect()
        })
        .collect();
    let inputs: Vec<Vec<_>> = codes
        .iter()
        .enumerate()
        .map(|(i, q)| {
            q.iter()
                .enumerate()
                .map(|(k, codes)| Activation {
                    codes,
                    scale: 1. / (1 + i + k) as f32,
                })
                .collect()
        })
        .collect();
    let matrices: Vec<_> = data
        .chunks_exact(stride)
        .map(|bytes| Matrix { bytes, grid })
        .collect();
    let count: usize = routes.iter().map(Vec::len).sum();
    let mut reference = vec![0f32; rows * count];
    let mut trial = reference.clone();
    let start = Instant::now();
    let mut targets = reference.chunks_exact_mut(rows);
    for (i, route) in routes.iter().enumerate() {
        for &index in route {
            let dest = targets.next().unwrap();
            for (row, y) in matrices[index].bytes.chunks_exact(pitch).zip(dest) {
                for (w, x) in row.chunks_exact(grid.bytes()).zip(&inputs[i]) {
                    *y += Expert::prepare(grid, w).unwrap().term(x.scale, x.codes);
                }
                *y = grid.normalize(*y).unwrap();
            }
        }
    }
    let direct = start.elapsed();
    let start = Instant::now();
    let mut targets = trial.chunks_exact_mut(rows);
    let mut groups = BTreeMap::new();
    for (i, route) in routes.iter().enumerate() {
        for &index in route {
            groups.entry(index).or_insert_with(Vec::new).push(Consumer {
                input: &inputs[i],
                output: targets.next().unwrap(),
            });
        }
    }
    let distinct = groups.len();
    let setup = start.elapsed();
    for (index, mut group) in groups {
        contract(matrices[index], &mut group).unwrap();
    }
    let shared = start.elapsed();
    assert!(reference
        .iter()
        .zip(&trial)
        .all(|(a, b)| a.to_bits() == b.to_bits()));
    println!("{{\"activations\":{},\"requests\":{},\"distinct\":{},\"directLogicalBytes\":{},\"sharedLogicalBytes\":{},\"matchedRows\":{},\"directNs\":{},\"groupingNs\":{},\"sharedIncludingGroupingNs\":{}}}",
        inputs.len(),count,distinct,count*stride,distinct*stride,trial.len(),direct.as_nanos(),setup.as_nanos(),shared.as_nanos());
}
