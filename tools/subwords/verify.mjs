import {predecessor,arithmetic} from '../interleave/history.mjs';
// Recompute the coordinate law independently of the executable trial.
// A Console checkpoint witnesses closure, not elapsed time or equality.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {geometry} from '../../native/subwords/lower.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {hostPair} from '../stream/verify.mjs';
import {deployed} from '../equations/verify.mjs';
import {verify as prior} from '../lanes/verify.mjs';
import {comparison,overlap} from '../../.agents/skills/prism-host-performance/scripts/comparison.mjs';
import baseline from '../../prism/lanes/browser.json' with {type:'json'};
import previous from '../../prism/lanes/emission.json' with {type:'json'};
import reference from '../../prism/lanes/numerical.json' with {type:'json'};

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const files=(...paths)=>paths.map(p=>identity(readFileSync(p,'utf8')));
export function prove(layout){
  assert.deepEqual(layout,geometry());
  const {terms,width,word,ratio,product,exponent,cells}=layout;
  const max=bits=>(1n<<BigInt(bits-1))-1n;
  const largest=shift=>BigInt(product)<<BigInt(shift);
  assert(cells>1&&terms>cells);
  const block=BigInt(terms);
  assert(block*largest(width-1)<=max(word));
  assert((block+1n)*largest(width-1)>max(word));
  // Even if every lane occupies this same bin, any projected prefix
  // fits alongside its retained word and incoming signed carry.
  const retained=(1n<<BigInt(word))-1n;
  const bound=block*largest(word-1)+retained+max(word)+1n;
  assert(bound<=max(2*word));
  for(let e=0;e<=exponent+exponent;e++){
    const index=Math.floor(e/width),slot=Math.floor(index/ratio);
    assert(index<cells);
    const origin=word*slot+width*(index-ratio*slot);
    assert.equal(origin+e%width,e);
  }
  return {layout,bound:String(bound),temporaryBytes:cells*BigInt64Array.BYTES_PER_ELEMENT};
}
export function plan(dir,artifact=deployed()){
  const {checks,linux,web,browser,shared,add,finish}=hostPair(dir,'subwords',previous,arithmetic(artifact,read(dir,'browser').wasmSha256));
  assert.deepEqual(shared.lanes,reference.linux);
  for(const [child,parent] of [[linux,reference.linux],[web,reference.browser]]){
    assert.equal(child.input,parent.output);
    assert.equal(child.inputReducer,parent.reducer);
    assert.equal(child.output,parent.output);
    assert.notEqual(child.reducer,parent.reducer);
    assert.deepEqual(child.contract,parent.contract);
    assert.deepEqual(child.layout,linux.layout);
  }
  const {edges,...legacy}=checks;
  assert.deepEqual(legacy,reference.checks);
  const field=linux.layout.exponent+2;
  // For both signs at each exponent sum, the witness checks the cell
  // boundary, span and cancellation, then faults surrounding the carry.
  assert.equal(edges,field*field+(2*field-1)*2*(3+5+3));
  const root=add('witnessed-rows',prior('prism/lanes'));
  const coordinates=add('finite-coordinates',prove(linux.layout),root);
  const lower=add('project-to-admitted-bins',files('native/subwords/lower.mjs','native/subwords/lower.sh',
    'tools/subwords/prepare.mjs','tools/subwords/bind.mjs','tools/subwords/browser.sh','tools/subwords/build.sh'),coordinates);
  const equality=add('full-span-and-cancellation',[checks,...files('tools/subwords/check.sh',
    'tools/subwords/edges.rs','tools/lanes/check.sh','tools/lanes/boundaries.rs','tools/check-radix.rs',
    'tools/stream/trial.rs','tools/stream/pair.mjs','tools/lanes/rejection.rs','tools/lanes/rejection.mjs')],lower);
  const paired=read(dir,'comparison');
  assert.deepEqual(paired.modules,[baseline.wasmSha256,browser.wasmSha256]);
  const measured=comparison(paired,[baseline,browser]);
  const traffic=overlap(read(dir,'result').teams);
  const timing=add('paired-measurements',{measured,traffic,evidence:identity(paired)},equality);
  return finish(add('ordered-carry',[linux.reducer,predecessor('tools/subwords/verify.mjs')],timing));
}
export function verify(dir){
  return check(plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'equivalence.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
