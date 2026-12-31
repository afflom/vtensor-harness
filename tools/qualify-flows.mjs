// Compile the declared dependency relations at the Console. A local hash
// authenticates transport only. Only Console can supply an issuer receipt.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {renameSync,rmSync,writeFileSync} from 'node:fs';
import {next,limit,prepareReceipts} from './flow-parts.mjs';

export async function consoleCall(name,args) {
  const id=randomUUID();
  const child=spawn('curl',['--fail-with-body','--silent','--show-error',
    '--header','Content-Type: application/json','--header','Accept: application/json, text/event-stream',
    '--data-binary','@-','https://prism.uor.foundation/mcp'],{stdio:['pipe','pipe','inherit']});
  const exit=once(child,'close');
  child.stdin.end(JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}}));
  let raw='';
  for await(const chunk of child.stdout.setEncoding('utf8'))raw+=chunk;
  assert.equal((await exit)[0],0,'Console transport failed');
  const reply=JSON.parse(raw);
  assert.equal(reply.id,id);
  return resultOf(reply,name);
}

export function resultOf(reply,name){
  const value=reply.result?.structuredContent;
  assert(!reply.error&&value,'Missing Console result for '+name);
  if(reply.result.isError){
    // A bounded-verifier refusal is evidence about admissible graph shape.
    assert.equal(name,'prism_flow_run');
    limit(value);
  }
  return value;
}

export function writeRecord(path,value){
  const part=path+'.'+randomUUID()+'.part';
  try {
    writeFileSync(part,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
    renameSync(part,path);
  }finally{rmSync(part,{force:true});}
}

function checkHeader(plan){
  assert(plan.steps.length>0);
  assert.deepEqual(Object.keys(plan).sort(),['action','initialCredits','steps']);
  assert.equal(plan.action,'create');
  assert(Number.isSafeInteger(plan.initialCredits)&&plan.initialCredits>0);
}

export function check(plan,record){
  return prepareCheck(record)(plan);
}

// This verifies local correspondence to one particular issuance. A new
// receipt, kernel or authority requires another verification snapshot.
export function prepareCheck(record){
  const {capacity,prior=[]}=record;
  assert(Array.isArray(prior));
  assert.equal(Boolean(capacity),prior.length>0,'Unjustified receipt partition');
  const bound=capacity?limit(capacity):null;
  const {resolve,seal}=prepareReceipts([...prior,record]);
  return plan=>{
    checkHeader(plan);
    if(bound!==null)assert(bound<plan.steps.length,'Contradictory verification capacity');
    assert.equal(resolve(plan,bound??plan.steps.length+1),null,'Unverified suffix');
    return seal;
  };
}

// A changed verifier may admit a different number of steps. Only its
// explicit capacity refusal authorizes a partition. Every bridge binds the
// actual preceding checkpoint and all incoming cross-partition edges.
export async function issue(plan,call=consoleCall){
  checkHeader(plan);
  for(const step of plan.steps){
    assert.deepEqual(Object.keys(step).sort(),['id','payloadKappa','requires']);
    assert.match(step.id,/^[A-Za-z0-9_.-]+$/);
    assert.match(step.payloadKappa,/^blake3:[0-9a-f]{64}$/);
    assert(Array.isArray(step.requires));
  }
  next(plan,[],plan.steps.length+1);
  const receipts=[];
  let capacity;
  let checkpoint=await call('prism_flow_run',plan);
  if(checkpoint.refused){
    capacity=checkpoint;
    const bound=limit(capacity);
    assert(bound<plan.steps.length,'Contradictory verification capacity');
    checkpoint=await call('prism_flow_run',next(plan,[],bound));
  }
  const bound=capacity?limit(capacity):plan.steps.length+1;
  for(;;){
    assert(checkpoint.checkpointKappa&&!checkpoint.refused,'Missing Console checkpoint');
    const verification=await call('prism_flow_verify',{flowRun:checkpoint});
    receipts.push({checkpoint,verification});
    const remaining=next(plan,receipts,bound);
    if(!remaining)break;
    checkpoint=await call('prism_flow_run',remaining);
  }
  const final=receipts.pop();
  const record=capacity?{...final,prior:receipts,capacity}:final;
  check(plan,record);
  return record;
}
