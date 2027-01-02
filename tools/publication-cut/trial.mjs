// Only the observer is adapted here. Serve the linked worker and reader.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {build,fields} from './lower.mjs';

const [work,arm]=process.argv.slice(2);
const read=path=>readFileSync(join(work,path),'utf8');
const {output,owner,reader,telemetry}=await build(join(work,'control'));
assert.deepEqual(JSON.parse(read('results/owner.json')),owner);
if(arm==='candidate'){
  assert.equal(read('candidate/esm/index.js'),output);
  for(const tree of ['overlay','.build/ui/apps/chat']){
    const dir='candidate/examples/main/'+tree+'/src/lib/wllama/';
    assert.equal(read(dir+'weight-reader.mjs'),reader);
    assert.equal(read(dir+'telemetry.mjs'),telemetry);
  }
}
const trial=new URL('../cover/trial.mjs?occupancy',import.meta.url);
let seen=false;
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==trial.href)return r;
  seen=true;
  let s=replace(Buffer.from(r.source).toString(),'worker(build),prior.worker','worker(build),candidate?binding.worker:prior.worker');
  s=replace(s,"join(work,'control',dir,k+'.mjs')","join(work,k==='weight-reader'?arm:'control',dir,k+'.mjs')");
  const counters=Object.values(fields).concat(['issuedBytes','withdrawnBytes','joinedBytes','transportReservedBytes','concurrentProofBytes','demandProofBytes','operandPlaceMicros','transportProducts','openedViews','joinedViews','requestedViews','rankDisplacedBytes','rankRestoredBytes','rankHits','rankPublishes','rankOffers']);
  s=replace(s,'    save(row);',`    if(output.first){
      row.atFirst=Object.fromEntries(Object.keys(counters).map(key=>[key,output.first[key]]));
      row.firstLeaves=output.first.leafReads;
    }
    save(row);`);
  return {...r,source:replace(s,'"routeCoefficients",',counters.map(k=>JSON.stringify(k)+',').join('')+'"routeCoefficients",')};
}});
await import('../coefficient-grant/probe.mjs').finally(()=>hook.deregister());
assert(seen);
