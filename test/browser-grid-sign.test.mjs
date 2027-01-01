import test from 'node:test';
import assert from 'node:assert/strict';
import {orientation} from '../prism/obligations/orientation.mjs';
import {evaluator} from '../prism/obligations/evaluate.mjs';
import {lower} from '../tools/grid-sign/lower.mjs';
import {verify} from '../tools/grid-sign/check.mjs';

test('one packed sign producer serves every ordered magnitude consumer',()=>{
  const {proof}=lower();
  const {parts,byte,lanes}=proof;
  const domain={lanes,byte,extent:parts.flat().length};
  const {program,projections,selectors}=orientation(domain,parts);
  assert.equal(program.key,proof.key);
  assert.equal(program.manifest.steps.filter(s=>s.operation==='broadcast').length,1);
  const backwards=parts.toReversed();
  assert.notEqual(orientation(domain,backwards).program.key,program.key);
  const repeated=parts.map(()=>parts[0]);
  assert.throws(()=>orientation(domain,repeated));
  assert.throws(()=>orientation(domain,parts.slice(1)));
  assert.throws(()=>orientation(domain,[parts.flat()]));
  const bind=(values,f)=>Object.fromEntries(Object.entries(values).map(([k,a])=>[k,x=>a.map((p,i)=>f(x,p,i))]));
  const apply=evaluator(program,{
    broadcast:x=>x,
    ...bind(projections,(x,p)=>x[p]),
    ...bind(selectors,(x,p,i)=>x[i]&p),
    nonzero:x=>x.map(Boolean),
    orient:(x,mask)=>x.map((v,i)=>mask[i]?-v:v)
  });
  for(const j of parts.flat()){
    const plane=new Uint8Array(proof.plane);
    plane[Math.floor(j/byte)]=1<<(j%byte);
    const inputs=parts.map(a=>a.map(i=>i+1));
    assert.deepEqual(apply(plane,...inputs).flat(),inputs.flat().map((v,i)=>j===i?-v:v));
  }
});
test('generated SIMD retains all code, position and sign-byte relationships',async()=>{
  const {proof:p}=lower();
  assert.equal(await verify(),p.banks*p.code*2**p.byte*p.parts.flat().length);
  assert.equal(p.magnitudeBytes*p.sign,p.signedBytes);
  assert.equal(p.magnitudeBytes,p.banks*p.code*p.grid);
});
