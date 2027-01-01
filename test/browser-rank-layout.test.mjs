import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {transpose} from '../prism/obligations/permutation.mjs';
import {read,tasks} from '../tools/residual/compare.mjs';
import {lower} from '../tools/rank-layout/lower.mjs';
import {transposeVisit} from '../tools/rank-layout/axes.mjs';
import {linked,domain,work,alternatives} from '../tools/rank-layout/evidence.mjs';
import {report} from '../tools/rank-layout/report.mjs';
import {layout} from '../tools/grid-index/lower.mjs';
import {expose} from '../tools/rank-layout/image.mjs';

const dir='prism/rank-layout';
const input=k=>read(dir,k);
const proof=input('layout');
const {grid:field,byte}=layout();
const difference=(x,y)=>x&~y;
test('rank transpose preserves every position and every nibble independently of the grid',()=>{
  const {layout:{reads,target,bytes,permutation}}=proof;
  assert.deepEqual(transpose(reads,byte,field,difference).layout,proof.layout);
  for(const [plane,indices] of reads.entries())for(const [j,x] of indices.entries()){
    const n=indices.length;
    const dest=x%n*reads.length+Math.floor(x/n);
    const index=permutation[dest%permutation.length];
    const pair=Math.floor(dest/permutation.length);
    const original=bytes[pair*2+Math.floor(index/2)]*2+index%2;
    assert.equal(original,j*2+plane);
    assert.equal(target[dest],original);
  }
  assert.equal(new Set(target).size,proof.lanes);
  assert(target.some((x,i)=>target[x]!==i));
});

test('an aliased, truncated, out-of-domain or unsupported permutation cannot reach the producer',()=>{
  const {reads}=proof.layout;
  const check=plan=>transpose(plan,byte,field,difference);
  for(const bad of [reads[1][0],-1,proof.lanes,0.5]){
    const plan=structuredClone(reads);
    plan[0][0]=bad;
    assert.throws(()=>check(plan));
  }
  assert.throws(()=>check([reads[0],reads[1].slice(1)]));
  const leaky=structuredClone(reads);
  const last=leaky[0].length-1;
  [leaky[0][0],leaky[0][last]]=[leaky[0][last],leaky[0][0]];
  assert.throws(()=>check(leaky));
  assert.throws(()=>transpose(reads,byte,field,()=>0));
});

test('the existing publication and reduction own their effects after lowering',()=>{
  const emission=input('emission');
  const {source,proof:actual}=lower(emission);
  assert.deepEqual(actual,proof);
  assert.equal(identity(source),proof.target);
  const prior=readFileSync('tools/browser-ranks.rs','utf8');
  const reduction='let n = i32x4_extract_lane';
  const end='// SAFETY:';
  const tail=text=>text.slice(text.indexOf(reduction),text.indexOf(end));
  assert.equal(tail(source),tail(prior));
  const write=source.indexOf('p.write(block)');
  assert(source.indexOf('if !raw.is_null() && strip == 0')<source.indexOf('let ordered'));
  assert(source.indexOf('let ordered')<write&&write<source.indexOf('*sum += term'));
  assert.throws(()=>lower(emission,prior.replace('pair(lo, even)','pair(lo, odd)')));
  assert.throws(()=>lower(emission,prior.replace('w.scale * a.scale','a.scale')));
});

test('the linked rank path and all previous reference digests are required',()=>{
  const rows=input('rows'),selected=input('selection');
  assert.deepEqual(linked(rows,proof),{sites:selected.sites,summary:selected.summary});
  const last=rows.observations.at(-1);
  const digest=last.digest;
  last.digest=identity('diverged');
  assert.throws(()=>linked(rows,proof));
  last.digest=digest;
  const record=rows.providers.at(-1).record;
  record.wat=record.wat.replace('i8x16.shuffle','i8x16.swizzle');
  assert.throws(()=>linked(rows,proof));
  assert.throws(()=>domain(input('domain')-1,input('differential')));
  assert.throws(()=>domain(input('domain'),input('differential')-1));
  assert.throws(()=>expose(Buffer.of(0),0));
});

test('publication and borrowing have distinct supports, including unretained calibration work',()=>{
  const {activity,observed}=input('selection');
  for(const k of tasks){
    const costs=work(proof,observed[k]);
    assert.deepEqual(costs,activity[k]);
    const {publish,borrow}=observed[k].demand.tiles;
    assert.equal(costs.served.products,publish.products+borrow.products);
    assert.equal(costs.served.publicationGroups*proof.lanes,publish.coefficients);
    assert.equal(costs.calibration.products,observed[k].demand.pricedProducts*2);
    borrow.products+=proof.lanes;
    const next=work(proof,observed[k]);
    assert.equal(next.served.publicationGroups,costs.served.publicationGroups);
    assert.equal(next.served.activationShuffles,costs.served.activationShuffles+proof.layout.reads.length);
    publish.coefficients++;
    assert.throws(()=>work(proof,observed[k]));
  }
});

test('a row-shared activation visits one private block within the existing grant',()=>{
  const {binding,programs}=transposeVisit(input('emission'));
  assert.equal(identity(programs.weight),proof.target);
  assert.equal(identity(programs.original),proof.source);
  assert.equal(binding.scratch,proof.groups*proof.lanes);
  assert(binding.peak<=binding.placement.grant.bytes);
  assert.deepEqual(binding.relation.scope.reads[0].sharedOver,[1]);
  const peers=input('peers'),rows=input('rows');
  const verify=()=>alternatives(peers,binding,rows,proof);
  assert.deepEqual(verify(),input('selection').comparison);
  const sample=peers.observations.at(-1);
  sample.height++;
  assert.throws(verify);
  sample.height--;
  sample.results.activation.borrow.pop();
  assert.throws(verify);
});

test('Prism Console binds both complete measurements and the final admission decision',()=>{
  assert.equal(report(dir),readFileSync(dir+'/README.md','utf8'));
});
