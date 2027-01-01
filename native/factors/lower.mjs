// The serialized pair law and guard are shared by both hosts. Only the
// lifetime of a decoded lane varies with its free indices.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import parent from '../../prism/subwords/numerical.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const once=(source,from,to)=>{
  assert.equal(source.split(from).length,2,'Missing or ambiguous '+from);
  return source.replace(from,()=>to);
};

export function projection(axes,inputs){
  assert.equal(new Set(axes).size,axes.length);
  return inputs.map(domain=>{
    assert.equal(new Set(domain).size,domain.length);
    for(const a of domain)assert(axes.includes(a));
    const last=axes.findLastIndex(axis=>domain.includes(axis));
    return {coordinates:axes.filter(a=>domain.includes(a)),scope:axes.slice(0,last+1),
      shared:axes.slice(last+1)};
  });
}
export const relation=projection(['stream','token','visible-key','head'],
  [['stream','token','head'],['stream','visible-key']]);

// One retained query bank spans the head axis. With this vectorization
// the head is a lane inside the bank instead of a separate observation.
export const bank=projection(['stream','token','visible-key','head'],
  [relation[0].coordinates.slice(0,-1),relation[1].coordinates]);

export function lower(ops,radix,proof){
  const previous=Object.values(parent).find(p=>p.output===sha(ops));
  assert(previous,'Unadmitted contraction host');
  assert.deepEqual(proof,previous);
  assert.equal(sha(radix),previous.reducer,'Unadmitted pair law');
  const body=radix.slice(radix.indexOf('    if x.len() == 0'));
  assert(body.includes('let a = left(a)?;'));
  // Abstract over the left representation, just as the right is abstract.
  let text=once(radix,'pub fn consume<T: Copy>','pub fn consume<L, T: Copy>');
  text=once(text,'ExactSizeIterator<Item = f32>','ExactSizeIterator<Item = L>');
  text=once(text,'left: impl Fn(f32)','left: impl Fn(L)');
  assert(text.endsWith(body));
  // Lift the existing checked factor producer and the existing reduction.
  const producer=ops.match(/for \(dst, &src\) in keys\.iter_mut\(\)\.zip\(d\.key\) \{[^}]+\}/g);
  assert.equal(producer?.length,1);
  const fill=once(once(producer[0],'keys.iter_mut()','target.iter_mut()'),'d.key','values');
  const call=radix.match(/consume\(x\.iter\(\)\.copied\(\), y, factor, Factor::new\)/g);
  assert.equal(call?.length,1);
  const pair=once(call[0],'factor, Factor::new','Some, Some');
  const output=ops+`
#[inline]
pub fn prepare_view(values: &[f32], target: &mut [radix::Factor]) -> Option<()> {
    if values.is_empty() || target.len() != values.len() { return None; }
    ${fill}
    Some(())
}
#[inline]
pub fn prepared_pair(x: &[radix::Factor], y: &[radix::Factor]) -> Option<f32> {
    radix::${pair}
}
`;
  return {ops:output,radix:text,evidence:{prior:previous.output,law:previous.reducer,
    domain:previous.contract,body:sha(body),program:sha(output),reducer:sha(text),bank:identity(bank)}};
}
if(import.meta.main){
  const [dir,file,previous]=process.argv.slice(2);
  const read=f=>readFileSync(join(dir,f+'.rs'),'utf8');
  const {ops,radix,evidence}=lower(read('ops'),read('radix'),JSON.parse(readFileSync(previous)));
  writeFileSync(join(dir,'ops.rs'),ops);
  writeFileSync(join(dir,'radix.rs'),radix);
  writeFileSync(file,JSON.stringify(evidence,null,2)+'\n');
}
