// Compose the admitted IQ3 coordinate permutations. The producer already
// owns the exact input codes. Keep the checkpoint ABI. Bind a distinct prepared type.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';

const read=p=>readFileSync(p,'utf8');
function rewrite(source,steps){
  for(const [key,change] of steps){
    assert.equal(source.split(key).length,2,String(key));
    source=source.replace(key,()=>change);
  }
  return source;
}

export function coordinates(packed){
  // AVX2 shuffle selects bytes in each half independently. The subsequent
  // four-word permutation joins the two even and two odd halves.
  const select=packed.match(/_mm256_permute4x64_epi64::<(0b[01_]+)>\(_mm256_shuffle_epi8\(v, parity\)\)/);
  assert(select&&packed.includes('order[i] = (2 * i) as i8;')&&
    packed.includes('order[i + half] = (2 * i + 1) as i8;'));
  const mask=Number(select[1].replaceAll('_',''));
  const bits=packed.match(/const EVEN_ODD: \[i8; size_of::<__m(\d+)i>\(\)\]/);
  assert(bits);
  const half=Number(bits[1])/Uint8Array.of(-1)[0].toString(2).length;
  const word=BigInt64Array.BYTES_PER_ELEMENT;
  const width=half*2;
  const fields=width/word;
  const lanes=Array.from({length:width},(_,i)=>i);
  const parity=lanes.map(i=>i-i%half+(i%(half/2))*2+Number(i%half>=half/2));
  const encoded=lanes.map(i=>parity[((mask>>>(Math.floor(i/word)*Math.log2(fields)))%fields)*word+i%word]);
  const ranks=lanes.map(i=>2*(i%half)+Math.floor(i/half));
  assert.deepEqual(encoded,ranks);
  const inverse=lanes.map(i=>ranks.indexOf(i));
  assert.deepEqual(inverse.map(i=>encoded[i]),lanes);
  // Native publication puts corresponding lanes in separate bit planes.
  // The existing resident decoder expands each plane in byte order.
  const publish=lanes.map(i=>[i%half,Math.floor(i/half)]);
  const consume=publish.map(([byte,plane])=>byte+plane*half);
  assert.deepEqual(consume,lanes);
  return {encoded,ranks,inverse,publish};
}

function carrier(symbols,order){
  assert.equal(order.publish.length,order.ranks.length);
  const start=symbols.indexOf('static WORDS:');
  const end=symbols.indexOf('    pub fn integer(',start);
  assert(start>=0&&end>start);
  const source=symbols.slice(start,end);
  const table=source.slice(0,source.indexOf('#[derive'))
    .replaceAll('u16','u32').replaceAll('* NIBBLE','* u8::BITS as usize').replace('WORDS','PLANAR');
  const record=source.slice(source.indexOf('#[derive')).replaceAll(/\bBlock\b/g,'NativeBlock');
  const decode=rewrite(record,[
    ['for i in 0..GROUP_CODES {','let word = |i:usize| {'],
    [/                let \[a, b\] = WORDS[\s\S]*?\n            \}/,`                PLANAR[code][bits]
            };
            for (i,dst) in dst.ranks[g].as_chunks_mut::<GRID>().0.iter_mut().enumerate(){
                *dst=(word(i) | (word(i + GROUP_CODES / 2) << NIBBLE)).to_le_bytes();
            }`]
  ]);
  return `\nconst _: () = {
    assert!(GRID == size_of::<u32>() && GROUP_CODES * GRID == GROUP);
    assert!(GROUP == 2 * PACKED && PACKED % GRID == 0);
    assert!(NIBBLE * 2 == u8::BITS as usize);
    assert!(GROUP == ${order.publish.length});
};\n${table}
const _: () = {
    let mut c = 0;
    while c < VECTORS {
        let mut s = 0;
        while s < PATTERNS {
            let mut i = 0;
            while i < GRID {
                let rank = (WORDS[c][s] as usize >> (i * NIBBLE)) % RANKS;
                assert!(PLANAR[c][s].to_le_bytes()[i] as usize == rank);
                i += 1;
            }
            s += 1;
        }
        c += 1;
    }
};
${decode}}\n`;
}

export function lower(src,prior){
  const load=name=>read(join(src,name+'.rs'));
  const packed=load('packed');
  const order=coordinates(packed);
  assert.equal(packed,read('native/packed.rs'));
  assert.equal(identity(load('leaves')),prior.updates.leaves.after);
  assert.equal(identity(load('runner')),prior.updates.runner.after);
  const changes={};
  function emit(name,steps){
    const source=load(name),value=rewrite(source,steps);
    changes[name]={before:identity(source),after:identity(value)};
    writeFileSync(join(src,name+'.rs'),value);
  }
  // Preserve the existing bounds on signed partial sums. Only the
  // permutation inside a group changes. No scale or float fold moves.
  const symbols=load('products/symbols');
  assert(symbols.includes('assert!(4 * (value as i32) * (-(i8::MIN as i32)) <= i16::MAX as i32);'));
  assert(symbols.includes('group[i] = x[2 * i];')&&symbols.includes('group[i + PACKED] = x[2 * i + 1];'));
  emit('products/symbols',[[symbols,symbols+carrier(symbols,order)]]);
  emit('packed',[
    [/const EVEN_ODD:[\s\S]*?\n\};\n/,''],
    [/    let parity = .*\n/,''],
    [/                \/\/ Operand stores all even lanes[^\n]*\n                let w = [^\n]*\n/,''],
    ['*slot = (w,','*slot = (v,'],
    ['groups.iter().zip(&a.codes)','groups.iter().zip(a.codes.as_chunks::<COEFFICIENTS>().0)'],
  ]);
  emit('leaf-x86',[
    ['Alphabet, Block, Operand,','Alphabet, NativeBlock as Block,'],
    ['use std::arch::x86_64::*;', 'use super::Operand;\nuse std::arch::x86_64::*;'],
    ['x.codes[i].as_ptr()', 'x.codes.as_chunks::<GROUP_LANES>().0[i].as_ptr()'],
  ]);
  emit('runner',[
    ['schedule, height, execution.threads, prepared.len(),\n            usize::try_from(blocks).map_err(BackendError::overflow)?)?;', 'schedule, height, execution.threads, prepared.len())?;']
  ]);
  emit('leaves',[
    ['symbols::{Block, Operand},','symbols::NativeBlock as Block,'],
    ['type Input = Vec<linear::GroupedQ8Block>;', 'type Operand = linear::GroupedQ8Block;\ntype Input = Vec<Operand>;\nconst _: fn(&Operand) -> &[i8; product::LANES] = |b| &b.codes;'],
    ['    inputs: Vec<Vec<Operand>>,\n',''],
    [/        inputs: &\[&Input\],\n        height: usize,\n        workers: usize,\n    \) -> bool/, '        height: usize,\n        workers: usize,\n    ) -> bool'],
    [/\n            && self.inputs.len\(\)[\s\S]*?\n            \}\)/,''],
    [/        let mut plans = Vec::with_capacity\(inputs.len\(\)\);[\s\S]*?require_tensor\(s.distinct.*?\?;\n/,''],
    ['        inputs: &[&Input],\n',''],
    ['            inputs: plans,\n',''],
    [/self.inputs\n[\s\S]*?\+ self.groups.capacity\(\)/,'self.groups.capacity()'],
    ['fn operands(&self) -> Vec<&[Operand]>',"fn operands<'a>(&self, inputs: &[&'a Input]) -> Vec<&'a [Operand]>"],
    ['self.inputs[i].as_slice()', 'inputs[i].as_slice()'],
    ['inputs * (blocks * size_of::<Operand>() + size_of::<Vec<Operand>>())','inputs * size_of::<&Input>()'],
    ['inputs: usize, blocks: usize','inputs: usize'],
    ['&& x.iter().all(|a| a.len() == blocks)',`&& x.iter().all(|a| a.len() == blocks && a.iter().all(|b| b.scale.is_finite()))
                && s.distinct.iter().all(|&i| i < x.len())`],
    [/        let route = match self.route.take\(\) \{[\s\S]*?\n        let mark = self.clock;/,`        // A route identifies indices and disjoint row intervals only.
        // Each consumer borrows the current grant's own codes and scales.
        self.borrowed_inputs += x.len() as u64;
        let route = match self.route.take() {
            Some(r) if r.matches(grid, s, height, team.threads) => {
                self.reuses += 1;
                r
            }
            previous => {
                drop(previous);
                self.plans += 1;
                Route::resolve(grid, s, height, team.threads)?
            }
        };
        let mark = self.clock;`],
    ['let operands = route.operands();', 'let operands = route.operands(x);'],
    ['let scratch = route.bytes() + operands.capacity()', 'let scratch = route.bytes() + std::mem::size_of_val(x) + operands.capacity()']
  ]);
  const proof={input:prior.output,order,changes};
  return {...proof,output:identity(proof)};
}
if(import.meta.main){
  const [src,path,prior]=process.argv.slice(2);
  writeFileSync(path,JSON.stringify(lower(src,JSON.parse(read(prior))),null,2)+'\n');
}
