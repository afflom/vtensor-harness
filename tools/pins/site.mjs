import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as parent} from '../segments/site.mjs';
import {program} from './program.mjs';
import {bindWorker,hash,bundle} from './lower.mjs';
import {fields,telemetry} from './telemetry.mjs';
import previous from '../../prism/segments/lifecycle.json' with {type:'json'};

export async function lower(){
  const {compiled,...binding}=await parent();
  const artifact=program();
  const {record,memory}=artifact;
  const file='weight-reader';
  let code=compiled[file];
  function change(key,value){
    assert.equal(code.split(key).length,2,String(key));
    code=code.replace(key,()=>value);
  }
  change('  const cells = { poolPlanMicros:', '  const cells = { '+
    Object.values(fields).map(k=>k+':0,').join('')+' poolPlanMicros:');
  change('verificationBytes: verifier_default.bytes +','verificationBytes: '+memory+' + verifier_default.bytes +');
  change('      return { ...after, ...memory, transportPeakBytes,',
    `      if(after.operandReservedBytes!==after.operandCommittedBytes+after.operandAbandonedBytes||
          after.operandPlacedBytes>after.operandReservedBytes||after.operandCommittedBytes>after.operandPlacedBytes||
          after.operandEarlyBytes>after.operandCommittedBytes||
          after.operandPins!==after.operandDrains||after.operandPinnedBytes!==after.operandDrainedBytes||
          after.operandAcquires!==after.operandPins+after.operandShares)throw Error('Unsettled browser operand lease');
      return { ...after, ...memory, transportPeakBytes,`);
  compiled[file]=code;
  const modules={...binding.modules,[file]:identity(code)};
  return {compiled,...binding,modules,operand:{record,memory,region:artifact.region,prelude:hash(await bundle(artifact)),telemetry:await telemetry()}};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  function replace(file,text,prior){
    assert.equal(identity(readFileSync(file,'utf8')),prior);
    writeFileSync(file+'.next',text,{flag:'wx'});
    renameSync(file+'.next',file);
  }
  const {compiled,...binding}=await lower();
  const file=join(root,'esm/index.js'),module=readFileSync(file,'utf8');
  const {next,proof,prelude}=await bindWorker(module,program());
  assert.equal(hash(prelude),binding.operand.prelude);
  for(const tree of ['overlay','.build/ui/apps/chat']){
    const dst=join(root,'examples/main',tree,'src/lib/wllama');
    for(const [name,text] of Object.entries(compiled))
      replace(join(dst,name+'.mjs'),text,previous.binding.modules[name]);
  }
  replace(file,next,identity(module));
  writeFileSync(join(root,'pins.json'),JSON.stringify({proof,binding}));
  console.log(proof,binding.operand.memory);
}
