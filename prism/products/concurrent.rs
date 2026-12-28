//! A single admitted coefficient view, any number of independent right sides.
//! The caller resolves provenance and partitions by operand, codec, shape,
//! reduction law and authority before lending any numerical storage.
//! Results stay in their original route slots. No cross-sequence reduction.
#![no_std]
#![forbid(unsafe_code)]
use disclosed::{Activation, Expert, Matrix};

pub struct Consumer<'a> {
    pub input: &'a [Activation<'a>],
    pub output: &'a mut [f32],
}

/// No allocation, waiting or pending requests. A provider may split the
/// ready set at any boundary while preserving each consumer's ordered fold.
/// Publish outputs only after success.
pub fn contract(matrix: Matrix<'_>, ready: &mut [Consumer<'_>]) -> Option<()> {
    let width = ready.first()?.input.len();
    let rows = ready.first()?.output.len();
    let block = matrix.grid.bytes();
    let pitch = block.checked_mul(width)?;
    if rows == 0
        || pitch == 0
        || rows.checked_mul(pitch)? != matrix.bytes.len()
        || ready
            .iter()
            .any(|c| c.input.len() != width || c.output.len() != rows)
    {
        return None;
    }
    for (r, row) in matrix.bytes.chunks_exact(pitch).enumerate() {
        for consumer in &mut *ready {
            consumer.output[r] = 0.;
        }
        for (j, bytes) in row.chunks_exact(block).enumerate() {
            let weight = Expert::prepare(matrix.grid, bytes)?;
            for consumer in &mut *ready {
                let x = &consumer.input[j];
                consumer.output[r] += weight.term(x.scale, x.codes);
            }
        }
        for consumer in &mut *ready {
            consumer.output[r] = matrix.grid.normalize(consumer.output[r])?;
        }
    }
    Some(())
}
