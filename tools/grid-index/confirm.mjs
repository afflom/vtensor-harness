import {compare} from './verify.mjs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import authority from '../../prism/quotient/timing.json' with {type:'json'};

export function protocol(original){
  const files=['verify.mjs','confirm.mjs','measure.sh','confirm.sh','trial.mjs',
    '../scaled/verify.mjs','../scaled/trial.mjs','../joins/promote.mjs','../interleave/trial.mjs',
    '../settle/confirm.mjs'].map(path=>[path,identity(readFileSync(new URL(path,import.meta.url),'utf8'))]);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps:[
    {id:'original',requires:[],payloadKappa:identity(original)},
    {id:'reverse-workloads',requires:['original'],payloadKappa:identity({files,order:['generation','prefill']})},
    {id:'require-independent-and-combined',requires:['reverse-workloads'],
      payloadKappa:identity({clocks:['elapsedMs','wallMs'],membership:['confirmation',['original','confirmation']],files})}
  ]};
}
if(import.meta.main){
  const dir=process.argv[2],file=join(dir,'protocol.json');
  assert(!existsSync(file)&&!existsSync(join(dir,'confirmation')));
  const graph=protocol(compare(dir));
  const receipt=await issue(graph);
  console.log(check(graph,receipt));
  writeRecord(file,receipt);
}
