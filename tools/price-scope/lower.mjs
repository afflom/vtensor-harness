// Compose the column placement and acquisition graphs. Only the observation
// of a price crosses the worker boundary. Row operands stay with their call.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {admitted} from '../prices/demand.mjs';
import {lower as publication} from '../acquired/lower.mjs';
import {lower as columns} from '../column-domain/lower.mjs';
import {replace} from '../ready/lower.mjs';
import projection from '../../prism/column-domain/projection.json' with {type:'json'};
import {bindLifecycle} from '../../src/prism/execution.mjs';
import admission from '../../prism/capabilities.json' with {type:'json'};
import sealed from '../../prism/column-domain/emission.json' with {type:'json'};

// Specialize acquisition from the supports of the observed rates. A winning
// program is a reduction over alternatives, never over workers or geometries.
export function scope({manifest,key},{v,w}){
  assert.equal(identity(manifest),key);
  const {guest}=bindLifecycle({...admission,validation:v,wasm:w});
  const {ports,steps,roots,reads}=manifest;
  assert.equal(roots.length,1);
  assert.equal(reads.length,1);
  const [{step,slot}]=reads, published=ports[slot];
  const domain=steps[step].axes, reduction=steps[roots[0].step];
  const mask=xs=>xs.reduce((n,x)=>n|1<<x,0);
  const except=(xs,ys)=>{
    const bits=guest.kappa_eval(mask(xs),mask(ys));
    return xs.filter(axis=>bits&(1<<axis));
  };
  const sharedOver=except(domain,published.axes);
  const owner=except(published.axes,reduction.bound);
  assert.equal(published.mode,'immutable');
  assert.deepEqual(except(domain,sharedOver),published.axes);
  assert.deepEqual(except(roots[0].write,owner),sharedOver);
  assert.deepEqual(except(domain,roots[0].write),reduction.bound);
  assert.deepEqual(owner,except(roots[0].write,sharedOver));
  const local=ports.filter(p=>p.slot!==slot);
  for(const p of local){
    assert.equal(p.mode,'state');
    assert.deepEqual(p.axes,domain);
  }
  // The acquired binding implements one geometry owner, one private
  // consumer coordinate and one ordered choice axis.
  assert.deepEqual([owner.length,sharedOver.length,reduction.bound.length],[1,1,1]);
  return {admission:w.blake3,owner,sharedOver,alternatives:reduction.bound,
    shared:slot,private:local.map(p=>p.slot),output:roots[0].write};
}

export function resolve(input=admitted(),emission=sealed){
  const {code:instrumented,proof}=publication(input);
  const {plan,demand}=proof;
  const {programs,rank,incumbent}=plan;
  // Project away diagnostic effects only. Keep the provider clocks, local
  // updates, bit comparisons and synchronization in the qualified program.
  const diagnostic=/^ *(?:if \(!local\.visits\[best\]\) )?prism_counts\[metric_(\w+)(?:\+best)?\]\.fetch_add\([^;]*;\n/gm;
  const fields=[...instrumented.matchAll(diagnostic)];
  const code=instrumented
    .replace(/enum prism_field [^]*?(?=extern "C" void prism_quoted_tile)/,'}\n')
    .replace(diagnostic,'');
  assert(fields.length&&fields.every(([,key])=>proof.names.includes(key)));
  assert(!/prism_counts|metric_|prism_quote_observation/.test(code));
  assert.deepEqual([...code.matchAll(/=measure\((\w+),/g)].map(m=>m[1]),programs);
  assert.deepEqual([...code.matchAll(/=measure_rank\((\w+)\)/g)].map(m=>m[1]),rank);
  assert.equal(code.split('agree();').length-1,programs.filter(p=>p!==incumbent).length+1);
  assert(code.includes('memory_order_acquire')&&code.includes('memory_order_release'));
  const count=visits=>visits.length+rank.length;
  return {code,proof:{columns:identity(projection),source:proof.source,publication:proof.target,
    scope:scope(demand,emission),observation:plan.key,decision:demand.key,programs,incumbent,
    original:count(plan.manifest.outputs),evaluations:count(programs),target:identity(code)}};
}
if(import.meta.main){
  const [before,input,after,output]=process.argv.slice(2);
  const root=dirname(input),file=join(root,'activations/src/lib.rs');
  const read=p=>readFileSync(p,'utf8');
  const write=(p,data)=>writeFileSync(p,data,{flag:'wx'});
  const emission=JSON.parse(read(join(root,'../results/emission.json')));
  const {target,rows,proof}=columns(read(input),read(file),emission);
  assert.deepEqual(proof,projection);
  const result=resolve(admitted(),emission);
  write(after,replace(read(before),admitted(),result.code));
  write(output,target);
  writeFileSync(file,rows);
  write(join(root,'projection.json'),JSON.stringify(proof,null,2)+'\n');
  console.log(JSON.stringify(result.proof,null,2));
}
