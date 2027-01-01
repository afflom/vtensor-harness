import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {identity} from '../../src/prism/intent.mjs';
import {fields as prior} from '../segments/telemetry.mjs';
export const ingressFields={
  'vtensor.operand.reserved_bytes':'operandReservedBytes',
  'vtensor.operand.committed_bytes':'operandCommittedBytes',
  'vtensor.operand.abandoned_bytes':'operandAbandonedBytes',
  'vtensor.operand.placed_bytes':'operandPlacedBytes',
  'vtensor.operand.early_bytes':'operandEarlyBytes',
  'vtensor.operand.place_us':'operandPlaceMicros'
};
export const fields={...ingressFields,
  'vtensor.proof.lanes':'proofLanes',
  'vtensor.proof.jobs':'proofJobs',
  'vtensor.proof.transfers':'proofTransfers',
  'vtensor.proof.returns':'proofReturns',
  'vtensor.proof.bytes':'proofBytes',
  'vtensor.proof.return_bytes':'proofReturnBytes',
  'vtensor.operand.dictionary_bytes':'dictionaryBytes',
  'vtensor.operand.dictionary_transfers':'dictionaryTransfers',
  'vtensor.operand.dictionary_reuses':'dictionaryReuses',
  'vtensor.operand.dictionary_selections':'dictionarySelections',
  'vtensor.operand.requests':'operandRequests',
  'vtensor.operand.prepares':'operandPrepares',
  'vtensor.operand.acquires':'operandAcquires',
  'vtensor.operand.pins':'operandPins',
  'vtensor.operand.shares':'operandShares',
  'vtensor.operand.drains':'operandDrains',
  'vtensor.operand.pinned_bytes':'operandPinnedBytes',
  'vtensor.operand.drained_bytes':'operandDrainedBytes'
};
async function bundle(additions){
  const src='src/telemetry.mjs';
  const marker="'vtensor.worker.verification_us': 'hashMicros',";
  const text=readFileSync(src,'utf8');
  assert.equal(text.split(marker).length,2);
  const contents=text.replace(marker,()=>marker+Object.entries(additions)
    .map(([key,value])=>JSON.stringify(key)+':'+JSON.stringify(value)+',').join(''));
  const {outputFiles:[file]}=await build({stdin:{contents,sourcefile:src,resolveDir:resolve('src')},
    bundle:true,format:'esm',platform:'browser',minify:true,write:false});
  return file.text;
}
export async function telemetry(){
  const original=await bundle(prior),next=await bundle({...prior,...fields});
  if(import.meta.main){
    for(const tree of ['overlay','.build/ui/apps/chat']){
      const file=join(resolve(process.argv[2]),'examples/main',tree,'src/lib/wllama/telemetry.mjs');
      assert.equal(identity(readFileSync(file,'utf8')),identity(original));
      writeFileSync(file+'.next',next,{flag:'wx'});
      renameSync(file+'.next',file);
    }
  }
  return {original:identity(original),next:identity(next),fields};
}
if(import.meta.main)console.log(await telemetry());
