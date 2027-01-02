// Record public fixture coordinates only in a private qualification tree.
// Neither timed browser arm exports the allocation history.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {cpSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {build,shadow} from './lower.mjs';
import {replace} from '../ready/lower.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const [work,arm]=process.argv.slice(2);
const diag=arm==='candidate';
const original=join(work,'control'),target=join(work,arm);
assert(['control','candidate'].includes(arm));
if(diag){
  const {output,proof}=await build(original,shadow);
  const owner={worker:proof,base:prior.worker,wasm:prior.wasmSha256};
  cpSync(original,target,{recursive:true,errorOnExist:true,force:false});
  writeFileSync(join(target,'esm/index.js'),output);
  writeFileSync(join(work,'results/owner.json'),JSON.stringify(owner,null,2)+'\n',{flag:'wx'});
}
const trial=new URL('../cover/trial.mjs?occupancy',import.meta.url);
const page=new URL('../probe-browser.mjs?coverage',import.meta.url);
const seen=new Set();
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==page.href&&url!==trial.href)return r;
  seen.add(url);
  let s=Buffer.from(r.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  if(url===trial.href){
    edit('worker(build),prior.worker','worker(build),candidate?binding.worker:prior.worker');
    edit('"routeCoefficients",','"rankOffers","rankPublishes","rankHits","rankClaimBytes","rankReleaseBytes","rankIncomplete","rankDisplacedBytes","rankSourceBytesAvoided","rankPlanningMicros","routeCoefficients",');
    if(diag){
      edit("if(task==='stream')options.sample=()=>{};",'options.recordRoutes=true;options.sample=()=>{};');
      edit('    save(row);','    writeFileSync(out+".events",JSON.stringify(output.requests),{flag:"wx"});save(row);');
    }
  }else if(diag){
    edit('requests.push([receipt.stride,receipt.operands]);',`const {trace,claims,operands,stride,role,materialized}=receipt;
      requests.push({trace,claims,operands,stride,role,reads:materialized?.keys??[],proofs:materialized?.verified??[]});`);
  }
  return {...r,source:s};
}});
await import('../coefficient-grant/probe.mjs').finally(()=>hook.deregister());
assert.equal(seen.size,2);
