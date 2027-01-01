import verifier from '../../prism/verifier.json' with {type:'json'};
import {dictionary} from './dictionary.mjs';
import {receipts} from './receipts.mjs';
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
  const {record}=artifact;
  const directory=dictionary().record;
  const memory=artifact.memory+directory.bytes;
  const item='units, leaf, index, consumers, family';
  assert.equal(compiled.startup.split(item).length,2);
  compiled.startup=compiled.startup.replace(item,item+', pack:()=>Uint8Array.fromBase64(leaves)');
  const file='weight-reader';
  let code=compiled[file];
  function change(key,value){
    assert.equal(code.split(key).length,2,String(key));
    code=code.replace(key,()=>value);
  }
  change('entry.leaf = proof.leaf;', 'entry.leaf = proof.leaf;entry.pack=proof.pack;');
  change('  const opened = /* @__PURE__ */ new WeakSet();','');
  change('  const addresses = bindings();','  const addresses = bindings();const dictionaries=('+
    receipts.toString()+')(pages,addresses,debit,payloadKappa,viewAddress);');
  const branch=code.slice(code.indexOf('      if (offsets.length > tensor.retention)'),code.indexOf('    debit("transportBytes", budgets.transportBytes ?? bytes2'));
  assert(branch.includes('opened.add(tensor)'));
  change(branch,`      const issued=dictionaries.open(tensor,name,blob,offsets,stride);
      pendingViews=issued.pending;
      return issued.frame;
    }
`);
  change('function confirm({ role, operands,','function confirm({ selection, role, operands,');
  change('    if (failed || !["expert", "row"].includes(role)',`    try {
      if (role==="expert" && pages.catalog && materialized!==void 0)
        pendingViews=dictionaries.accept(pendingViews,selection,stride);
      else if(selection!==void 0||pendingViews?.keys)throw Error("Unexpected dictionary receipt");
    }catch(error){failed=error;throw error;}
    if (failed || !["expert", "row"].includes(role)`);
  change('function externalMemory(arenaBytes, ringBytes, pages, residentBytes) {',
    'function proofWidth(pages,workers){return pages?.catalog?Math.min(pages.routingWidth,workers):1;}'+
    'function externalMemory(arenaBytes, ringBytes, pages, workers, residentBytes) {');
  change('externalMemory(arenaFootprint, capacity, indexed ? pages : null)',
    'externalMemory(arenaFootprint, capacity, indexed ? pages : null,options.n_threads)');
  change('externalMemory(arena.buffer.byteLength, capacity, pages, budgets.residentBytes)',
    'externalMemory(arena.buffer.byteLength, capacity, pages, activation?.workers,budgets.residentBytes)');
  change('      return issued.frame;', '      issued.frame.lanes=proofWidth(pages,activation.workers);return issued.frame;');
  change('  const cells = { poolPlanMicros:', '  const cells = { '+
    Object.values(fields).map(k=>k+':0,').join('')+' poolPlanMicros:');
  change('verificationBytes: verifier_default.bytes +','verificationBytes: '+memory+' + proofWidth(pages,workers)*verifier_default.bytes +');
  change('      return { ...after, ...memory, transportPeakBytes,',
    `      if(after.proofTransfers!==after.proofReturns||after.proofBytes!==after.proofReturnBytes)throw Error('Unsettled verification lane');
      if(after.dictionarySelections!==after.dictionaryTransfers+after.dictionaryReuses||
          after.operandReservedBytes!==after.operandCommittedBytes+after.operandAbandonedBytes||
          after.operandPlacedBytes>after.operandReservedBytes||after.operandCommittedBytes>after.operandPlacedBytes||
          after.operandEarlyBytes>after.operandCommittedBytes||
          after.operandPins!==after.operandDrains||after.operandPinnedBytes!==after.operandDrainedBytes||
          after.operandAcquires!==after.operandPins+after.operandShares)throw Error('Unsettled browser operand lease');
      return { ...after, ...memory, transportPeakBytes,`);
  compiled[file]=code;
  const modules={...binding.modules,startup:identity(compiled.startup),[file]:identity(code)};
  return {compiled,...binding,modules,operand:{record,memory,directory,laneBytes:verifier.bytes,region:artifact.region,prelude:hash(await bundle(artifact)),telemetry:await telemetry()}};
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
