//! Native execution of the same pinned ordered coefficient program.
use prism_products::*;
pub type Group = (f32, [i8; LANES], [i16; PARTS]);
pub type Packet = (f32, [i8; Q8_WIDTH]);
pub fn q8(row: &[u8], packets: &[Packet]) -> f32 {
    row.chunks_exact(Q8_BYTES)
        .zip(packets)
        .map(|(b, (d, x))| Q8::prepare(b).unwrap().product(*d, x))
        .sum()
}
pub fn k<const FMT: u32>(row: &[u8], p: &[Group]) -> f32 {
    let e = match FMT {
        12 => Encoding::AffineFour,
        13 => Encoding::AffineFive,
        14 => Encoding::SignedSix,
        _ => unreachable!(),
    };
    let mut acc = Accumulator::default();
    for (b, (d, x, s)) in row.chunks_exact(e.bytes()).zip(p) {
        acc.apply(&Block::prepare(e, b).unwrap(), *d, x, s)
    }
    acc.finish().unwrap()
}
pub fn iq<const EXPLICIT: bool>(row: &[u8], p: &[Group]) -> f32 {
    let grid = if EXPLICIT {
        Grid::Explicit
    } else {
        Grid::Indexed
    };
    grid.normalize(
        row.chunks_exact(grid.bytes())
            .zip(p)
            .map(|(b, (d, x, _))| Expert::prepare(grid, b).unwrap().term(*d, x))
            .sum(),
    )
    .unwrap()
}
