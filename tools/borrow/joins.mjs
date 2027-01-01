// Reuse the actual released single-input kernel as an independent oracle.
// Change every live scale under identical geometry, change the ordering,
// then withdraw each read in turn. Keep a single physical publication.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const dir=process.argv[2];
const source=readFileSync(join(dir,'borrow-check.rs'),'utf8');
const from=source.indexOf('    let mut samples = ');
const end=source.indexOf('fn main()');
assert(from>0&&end>from);
const calls=source.slice(end).replace('        exhaustive(grid);','');
assert(!calls.includes('exhaustive'));
const harness=source.slice(0,from).replace('use std::{hint::black_box, time::Instant};','')+`
    drop(inputs);
    drop(staged);
    drop(staging);
    let mut live=x;
    for input in &mut live {
        for block in input {block.scale = -block.scale;}
    }
    let inputs:Vec<_>=live.iter().map(Vec::as_slice).rev().collect();
    let oracle:Vec<Vec<f32>>=packed(inputs.iter().copied()).iter().map(|single|{
        let mut answer=vec![0.;rows];
        reference.fold(prior::View::Encoded(&raw),&[single],0,&mut answer).unwrap();
        answer
    }).collect();
    let mut reductions=0usize;
    let mut traversals=0usize;
    for omitted in 0..=width {
        let keep:Vec<_>=(0..width).filter(|i|*i!=omitted).collect();
        let active:Vec<_>=keep.iter().map(|i|inputs[*i]).collect();
        if active.is_empty(){continue;}
        let mut joined=vec![f32::NAN;rows*active.len()];
        for view in [next::View::Encoded(&raw),next::View::Resident(&published)] {
            joined.fill(f32::NAN);
            kernel.fold(view,&active,0,&mut joined).unwrap();
            for (r,row) in joined.chunks_exact(active.len()).enumerate(){
                for (y,i) in row.iter().zip(&keep){
                    assert_eq!(y.to_bits(),oracle[*i][r].to_bits());
                }
            }
            traversals+=rows*blocks;
            reductions+=joined.len();
        }
    }
    println!("{grid:?} {rows} {blocks} {width} {traversals} {reductions}");
}
`+calls;
const file=join(dir,'joins-check.rs'),bin=join(dir,'joins-check');
writeFileSync(file,harness);
execFileSync('rustc',['--edition','2021','-O',file,'-o',bin],{stdio:'inherit'});
const rows=execFileSync(bin,{encoding:'utf8'}).trim().split('\n').map(line=>{
  const [grid,...rest]=line.split(' ');
  const [rows,blocks,width,traversals,reductions]=rest.map(Number);
  return {shape:[grid,rows,blocks,width],traversals,reductions};
});
console.log(JSON.stringify(rows,null,2));
