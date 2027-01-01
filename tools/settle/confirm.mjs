// Bind the order reversal and both selection criteria before collecting
// the confirmation sample. All launches survive, including a failed block.
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {decision} from '../joins/promote.mjs';
import {evaluate} from './observe.mjs';
import authority from '../../prism/view-owner/equivalence.json' with {type:'json'};
const tasks=['generation','prefill'];
const read=(dir,k)=>JSON.parse(readFileSync(join(dir,k+'.json')));
const block=dir=>Object.fromEntries(tasks.map(k=>[k,read(dir,k)]));
export function protocol(sample,original){
  const first=evaluate(sample,original);
  const inputs=['measure.sh','confirm.sh','confirm.mjs','observe.mjs','trial.mjs','lower.mjs',
    '../critical/observe.mjs','../joins/promote.mjs','../pins/trial.mjs','../arrival/trial.mjs'];
  const files=inputs.map(path=>[path,identity(readFileSync(new URL(path,import.meta.url),'utf8'))]);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps:[
    {id:'original-comparison',requires:[],payloadKappa:identity({sample,original,first})},
    {id:'reverse-workloads',requires:['original-comparison'],payloadKappa:identity({files,tasks})},
    {id:'require-independent-and-combined',requires:['reverse-workloads'],payloadKappa:identity({
      clock:['elapsedMs','wallMs'],membership:['confirmation',['original','confirmation']],policy:identity(files)})}
  ]};
}
export function select(sample,original,confirmation){
  const initial=evaluate(sample,original);
  const independent=evaluate(sample,confirmation);
  const rows={};
  for(const key of tasks){
    const seen=new Set();
    rows[key]=[...original[key],...confirmation[key]].map(row=>{
      const address=identity(row);
      assert(!seen.has(address),'Repeated launch record');
      seen.add(address);
      assert.equal(row.workers,original[key][0].workers);
      for(const field of ['routingWidth','verifiedBytes','loaderBytes','rowProofBytes','transportPeakBytes'])
        assert.equal(row[field],original[key][0][field]);
      return {candidate:row.worker.workerSha256===initial.candidate,elapsedMs:row.elapsedMs,wallMs:row.wallMs};
    });
  }
  const combined=decision(rows);
  const promote=independent.promote&&combined.promote;
  const {control,candidate}=initial;
  return {initial,independent,combined,control,candidate,promote,selected:promote?candidate:control};
}
export function bind(dir){
  const sample=read(dir,'lifecycle'),original=block(dir);
  const commitment=check(protocol(sample,original),read(dir,'protocol'));
  const confirmation=block(join(dir,'confirmation'));
  return {sample,trials:{original,confirmation,commitment},selection:select(sample,original,confirmation)};
}
if(import.meta.main){
  const dir=process.argv[2],path=join(dir,'protocol.json');
  assert(!existsSync(path)&&!existsSync(join(dir,'confirmation')));
  const graph=protocol(read(dir,'lifecycle'),block(dir));
  const receipt=await issue(graph);
  console.log(check(graph,receipt));
  writeRecord(path,receipt);
}
