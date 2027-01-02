import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {pullback} from '../../prism/obligations/packed-order.mjs';
import {replace} from '../ready/lower.mjs';
import {lower as interleave} from '../interleave/lower.mjs';
import {bind,prepare as destination} from '../coefficient-grant/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
import coordinates from '../../prism/interleave/coordinates.json' with {type:'json'};
import admission from '../../prism/packed-order/admission.json' with {type:'json'};

const read=f=>readFileSync(f,'utf8');
const baseline=interleave(read('prism/products/rows.rs'));
assert.deepEqual(baseline.proof,coordinates);
const {guest}=bindLifecycle({...admission,prismModel:admission.validation.prismModel});
const {order,words,bytes}=coordinates.relation;
// Interpret the address and scale projections of the sealed C1/C2 and
// C10/C11 producer. Numerical operations stay in the original Rust.
export function derive(){
  const {families}=bind();
  const group=bytes*2,lanes=words*group,planes=words/2;
  return families.map(({encoding,name})=>{
    const signed=encoding==='SignedSix';
    const addresses=Array.from({length:lanes},(_,i)=>{
      const g=Math.floor(i/group),l=i%group;
      const bank=Math.floor(g/planes),plane=g%planes;
      const row=signed?bank*(planes/2)+plane%2:Math.floor(g/2);
      const address={low:row*group+l};
      if(signed)address.high=bank*group+l;
      if(encoding==='AffineFive')address.high=l;
      return {address,invariant:{factor:signed?Math.floor(i/bytes):g,
        nibble:signed?Math.floor(plane/2):g%2,high:signed?plane:g}};
    });
    const fields=pullback(order,addresses,(a,b)=>guest.kappa_eval(a,b));
    return {encoding,name,fields,relation:identity(addresses),
      before:lanes/words,after:Object.values(fields).reduce((a,b)=>a+b)};
  });
}

// The same lane relation governs both sides of the dot. The array shape is
// established at compile time and the typed slice checks its exact extent.
export function prepare(rows=baseline.rows){
  assert.equal(rows,baseline.rows);
  const plans=derive();
  const sizes=key=>[...new Set(plans.map(p=>p.fields[key]).filter(Boolean))];
  const [low]=sizes('low');
  assert.equal(sizes('low').length,1);
  const [four,five,six]=plans;
  assert.deepEqual(plans.map(p=>p.encoding),['AffineFour','AffineFive','SignedSix']);
  assert(!four.fields.high);
  let body=destination(rows,'block');
  // The caller supplies a constant encoding. Specialize before any plane is read.
  body=replace(body,'pub fn prepare(&mut self, kind:',`#[inline(always)]
    pub fn prepare(&mut self, kind:`);
  const late=body.slice(body.indexOf('        // Pair positions'),body.indexOf('        self.scale ='));
  assert(late.includes('crate::coordinates::weight(group);'));
  body=replace(body,late,'');
  const inline=(name,n)=>'let '+name+' = packed::<'+n+'>('+name+');\n                let '+name+' = '+name+'.as_flattened();';
  const split='let (factors, high) = header[HALF * 2..].split_at(FACTORS);';
  body=replace(body,split,split+'\n                '+inline('low',low));
  body=replace(body,'Some(high),','Some(packed::<'+five.fields.high+'>(high)),');
  body=replace(body,'if let Some(plane) = high {','if let Some(plane) = high.as_ref() {\n                            let plane = plane.as_flattened();');
  const tail='let (scales, d) = tail.split_at(PARTS);';
  body=replace(body,tail,[tail,inline('low',low),inline('high',six.fields.high)].join('\n                '));
  return body+`
const _: () = {
    assert!(HALF_GROUP == ${bytes} && SUMS == ${words});
    assert!(LOW_BYTES == ${low} * HALF_GROUP);
    assert!(HIGH_BYTES == ${five.fields.high} * HALF_GROUP);
    assert!(HIGH_BYTES * 2 == ${six.fields.high} * HALF_GROUP);
};
#[inline(always)]
fn packed<const N: usize>(src: &[u8]) -> [[u8; HALF_GROUP]; N] {
    let (chunks, end) = src.as_chunks::<HALF_GROUP>();
    assert!(end.is_empty() && chunks.len() == N);
    const ORDER: [usize; HALF_GROUP] = [${order.join(', ')}];
    core::array::from_fn(|i| ORDER.map(|lane| chunks[i][lane]))
}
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
    guest:admission.wasm.blake3,prior:projection.rows,rows:identity(rows),visitor:identity(visitor(lib)),plans:derive()}};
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
