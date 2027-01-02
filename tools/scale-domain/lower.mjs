import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {factor} from '../../prism/obligations/scale-domain.mjs';
import {lowerSupport} from '../../prism/obligations/support.mjs';
import {replace} from '../ready/lower.mjs';
import {lower as interleave} from '../interleave/lower.mjs';
import {bind,prepare as destination} from '../coefficient-grant/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
import coordinates from '../../prism/interleave/coordinates.json' with {type:'json'};
import admission from '../../prism/scale-domain/admission.json' with {type:'json'};

const read=f=>readFileSync(f,'utf8');
const baseline=interleave(read('prism/products/rows.rs'));
assert.deepEqual(baseline.proof,coordinates);
const {guest}=bindLifecycle({...admission,prismModel:admission.validation.prismModel});
const {relation}=coordinates;
const {bytes,words,bits}=relation;
const {families}=bind();
const width=bits/bytes;
const scaleBits=Number(baseline.rows.match(/const SCALE_BITS: usize = (\d+);/)[1]);
const group=Uint32Array.BYTES_PER_ELEMENT*width,lanes=words*group;
const domain={lanes,group,activation:2**(width-1),code:2**(scaleBits-1),
  scale:Math.max(2**scaleBits-1,2**(width-1))};
const {program,shuffle,bounds,symbolic}=factor(relation,domain,(a,b)=>guest.kappa_eval(a,b));
export function derive(){
  return {domain,bounds,program:program.key,shuffle,symbolic:identity(symbolic),families,
    products:lanes,scaledDots:lanes/group*shuffle.length};
}

function compose(){
  const literal=(n,expression)=>Array.from({length:n},(_,i)=>expression(i)).join(', ');
  const vector=(kind,n,access)=>kind+'x'+n+'('+literal(n,access)+')';
  const load=(name,offset)=>vector('i8',bytes,i=>name+'['+(offset+i)+']');
  const sources=shuffle.flatMap((_,j)=>['a','b'].map(name=>load(name,j*bytes)));
  sources.push(vector('i16',words,i=>'f['+(i%shuffle.length)+']'));
  const {lines,outputs}=lowerSupport(program,sources,{
    mul0:(a,x)=>'i16x8_extmul_low_i8x16('+a+', '+x+')',
    mul1:(a,x)=>'i16x8_extmul_high_i8x16('+a+', '+x+')',
    add:(x,y)=>'i16x8_add('+x+', '+y+')',
    zip0:(a,b)=>'i16x8_shuffle::<'+shuffle[0].join(',')+'>('+a+','+b+')',
    zip1:(a,b)=>'i16x8_shuffle::<'+shuffle[1].join(',')+'>('+a+','+b+')',
    dot:(x,s)=>'i32x4_dot_i16x8('+x+','+s+')'
  });
  return lines.concat(outputs.map((out,i)=>{
    const name=['lo','hi'][i];
    return name+' = i32x4_add('+name+', '+out+');';
  })).join('\n                ');
}
export function prepare(rows=baseline.rows){
  assert.equal(rows,baseline.rows);
  let body=destination(rows,'block');
  const edit=(old,next)=>{body=replace(body,old,next);};
  const block=body.slice(body.indexOf('pub struct Block {'),body.indexOf('impl Accumulator {'));
  const late=block.slice(block.indexOf('        // Pair positions'),block.indexOf('        self.scale ='));
  assert(late.includes('crate::coordinates::weight(group);'));
  edit(late,'');
  edit('pub struct Block {\n    coefficients: [i16; LANES],',
    'pub struct Block {\n    coefficients: [i8; LANES],\n    factors: [i16; PARTS],');
  edit('Self { coefficients: [0; LANES], minima:', 'Self { coefficients: [0; LANES], factors: [0; PARTS], minima:');
  edit('pub fn prepare(&mut self, kind:', '#[inline(always)]\n    pub fn prepare(&mut self, kind:');
  edit('#[inline]\n    pub fn apply(&mut self, w: &Block,', '#[inline(always)]\n    pub fn apply(&mut self, w: &Block,');
  const minima='minima[g * n..(g + 1) * n].fill(i16::from(m));';
  edit(minima,minima+'\n                    self.factors[g*n..(g+1)*n].fill(i16::from(s));');
  edit('*c = i16::from(s) * i16::from(code);','*c = code as i8;');
  const scales='let (scales, d) = tail.split_at(PARTS);';
  edit(scales,scales+'\n                for (f, &s) in self.factors.iter_mut().zip(scales) { *f = i16::from(s as i8); }');
  edit('*c = code * i16::from(scales[(g * GROUP + l) / HALF_GROUP] as i8);','*c = code as i8;');
  const range=body.slice(body.indexOf('            for (a, b) in w\n'),body.indexOf('            [\n                i32x4_extract_lane'));
  assert(range.includes('crate::coordinates::activation(b)'));
  edit(range,`            for ((a,b),f) in w.coefficients.as_chunks::<GROUP>().0.iter()
                .zip(codes.as_chunks::<GROUP>().0)
                .zip(w.factors.as_chunks::<{GROUP/HALF_GROUP}>().0)
            {
                ${compose()}
            }
`);
  // The target has only one realization. Do not leave an invalid scalar
  // arm in the specialized module if the target features change.
  const scalar=body.slice(body.indexOf('        #[cfg(not(',body.indexOf('impl Accumulator {')),
    body.indexOf('        let scale = w.scale * d;'));
  assert(scalar.includes('partial[j] +='));
  edit(scalar,'');
  return body+`
const _: () = {
    assert!(cfg!(all(target_arch="wasm32",target_feature="simd128")));
    assert!(LANES == ${lanes} && GROUP == ${group} && HALF_GROUP == ${bytes});
    assert!(SUMS == ${words} && SCALE_BITS == ${scaleBits} && NIBBLE+1 <= SCALE_BITS-1);
};
`;
}
function visitor(lib){
  const start=lib.indexOf('unsafe fn visit<'),end=lib.indexOf('// The embedding provider grants',start);
  assert(start>=0&&end>start);
  return lib.slice(start,end);
}
export function lower(){
  const {lib}=bind();
  const rows=prepare();
  return {span:visitor(lib),rows,proof:{source:coordinates.output,adapter:coordinates.adapter,
    guest:admission.wasm.blake3,prior:projection.rows,rows:identity(rows),visitor:identity(visitor(lib)),law:derive()}};
}
if(import.meta.main){
  const {admit}=await import('./admit.mjs');
  await admit();
  const dir=join(process.argv[2],'activations/src');
  const {span,rows,proof}=lower();
  const input=read(join(dir,'lib.rs'));
  assert.equal(identity(input),projection.rows);
  const {lib}=bind(input);
  assert.equal(visitor(lib),span);
  assert.equal(read(join(dir,'rows.rs')),baseline.rows);
  assert.equal(read(join(dir,'coordinates.rs')),baseline.source);
  writeFileSync(join(dir,'lib.rs'),lib);
  writeFileSync(join(dir,'rows.rs'),rows);
  console.log(JSON.stringify(proof,null,2));
}
