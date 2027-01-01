import {hash,bundle} from '../pins/lower.mjs';
import {program} from '../pins/program.mjs';
import {prelude,fields,bundleTelemetry,bind,replace} from './lower.mjs';
import {lower as parent} from '../loader/site.mjs';
import {fields as original} from '../pins/telemetry.mjs';
import {fields as segments} from '../segments/telemetry.mjs';
import {identity} from '../../src/prism/intent.mjs';
import previous from '../../prism/loader/lifecycle.json' with {type:'json'};
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';

async function compile(){
  const {compiled,...prior}=await parent();
  assert.deepEqual(prior,previous.binding);
  const name='weight-reader';
  let code=compiled[name];
  code=replace(code,'issued.frame.lanes=','issued.frame.capacity=pages.workerBytes;issued.frame.lanes=');
  code=replace(code,'const cells = { operandReservedBytes:0,','const cells = { '+
    Object.values(fields).map(field=>field+':0,').join('')+'operandReservedBytes:0,');
  code=replace(code,'if(after.proofTransfers!==after.proofReturns',
    "if(after.sharedProofJobs>after.proofJobs||after.sharedProofBytes>after.operandPlacedBytes)throw Error('Invalid shared proof accounting');\n      if(after.proofTransfers!==after.proofReturns");
  compiled[name]=code;
  const schema={...original,...fields};
  const telemetry=await bundleTelemetry({...segments,...schema});
  const next=await prelude();
  const binding={...prior,modules:{...prior.modules,[name]:identity(code)},operand:{...prior.operand,
    prelude:hash(next),telemetry:{original:prior.operand.telemetry.next,next:identity(telemetry),fields:schema}}};
  return {compiled,binding,telemetry,next};
}
export async function lower(){
  const {compiled,binding}=await compile();
  return {compiled,...binding};
}
export async function install(root,previous,compile,prior){
  const pin=join(root,'pins.json');
  assert.deepEqual(JSON.parse(readFileSync(pin)),{proof:previous.worker,binding:previous.binding});
  const {compiled,binding,telemetry,next}=await compile();
  const file=join(root,'esm/index.js');
  const {proof,output}=bind(readFileSync(file,'utf8'),await prior(),next,previous);
  for(const tree of ['overlay','.build/ui/apps/chat']){
    const dst=join(root,'examples/main',tree,'src/lib/wllama');
    for(const [name,text] of [['weight-reader',compiled['weight-reader']],['telemetry',telemetry]]){
      const path=join(dst,name+'.mjs');
      assert.equal(identity(readFileSync(path,'utf8')),name==='telemetry'?previous.binding.operand.telemetry.next:previous.binding.modules[name]);
      writeFileSync(path,text);
    }
  }
  writeFileSync(file,output);
  writeFileSync(pin,JSON.stringify({proof,binding}));
  console.log(proof);
}
if(import.meta.main)await install(process.argv[2],previous,compile,()=>bundle(program()));
