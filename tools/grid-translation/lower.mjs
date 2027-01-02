// Compose the two sealed lowerings at the immutable dictionary boundary.
// Only the materialized producer changes address calculation. The unit
// consumer still borrows its scalar indexed operands directly.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as affine} from '../affine-dot/lower.mjs';
import {lower as addresses} from '../grid-index/lower.mjs';
import {replace} from '../ready/lower.mjs';

const read=file=>readFileSync(file,'utf8');
function producer(source){
  const [part]=source.match(/let groups = core::array::from_fn\(\|g\| \{[^]*?\n        \}\);/g)??[];
  assert(part);
  return part;
}
export function compose(prior,index,original){
  const {target,proof,packed,body}=prior;
  const {domain,keys}=index.proof;
  assert.equal(identity(original),index.proof.input);
  assert.equal(identity(index.source),index.proof.target);
  assert.equal(identity(target),proof.target);
  assert.equal(identity(packed),proof.table);
  for(const key of ['codec','code','banks','grid','sign'])assert.equal(proof[key],domain[key]);
  assert.equal(domain.words*domain.grid,proof.parts.flat().length);
  assert.equal(domain.span*domain.banks*domain.grid,proof.tableBytes);
  const translate=text=>text.replaceAll('VECTORS_BY_SIGN','TRANSLATED_WORDS');
  const before=producer(original),after=producer(index.source);
  assert.equal(replace(original,before,after),index.source);
  assert.equal(producer(target),translate(before));
  // The slot function must commute with pointwise translation of every word.
  const result=replace(target,translate(before),translate(after));
  assert.equal(result.split(body).length-1,proof.consumers);
  return {target:result,proof:{...proof,target:identity(result),parent:proof.target,
    addresses:index.proof,key:identity({keys,dot:proof.key,table:proof.table,domain})}};
}
export function lower(emission){
  return compose(affine(emission),addresses(),read('tools/packed-simd.rs'));
}

if(import.meta.main){
  const [root,out]=process.argv.slice(2);
  const file=n=>join(root,'activations/src',n);
  const {target,proof}=lower(JSON.parse(read(join(out,'emission.json'))));
  assert.equal(identity(read(file('packed.rs'))),proof.table);
  assert.equal(identity(read(file('simd.rs'))),proof.parent);
  writeFileSync(file('simd.rs'),target);
  console.log(JSON.stringify(proof,null,2));
}
