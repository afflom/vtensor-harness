import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as parent} from '../boundaries/site.mjs';
import {cursor,bindRows,selectRows,projectRows} from './views.mjs';
import {dictionary} from '../../native/continuous/model.mjs';
import verifier from '../../prism/verifier.json' with {type:'json'};
import catalog from '../../prism/segments/catalog.json' with {type:'json'};

function editor(text){
  return {
    change(key,value){
      assert.equal(text.split(key).length,2,String(key));
      text=text.replace(key,()=>value);
    },
    result:()=>text
  };
}
export function bind(startup,reader){
  const {key,...plan}=catalog;
  assert.equal(identity(plan),key);
  assert.equal(plan.root,dictionary.root);
  assert.equal(plan.dictionary,dictionary.key);
  assert.equal(plan.verifier,verifier.source);
  const tables=plan.shards.map(({segments,leaves})=>({segments,leaves}));
  const memory=tables.reduce((n,s)=>n+(s.leaves?.length??0)*Uint16Array.BYTES_PER_ELEMENT,0);
  const definitions=plan.shards.map(({ranges,kappa},coordinate)=>({coordinate,ranges,kappa,
    bytes:ranges.reduce((n,[a,b])=>n+b-a,0)}));
  const boot=editor(startup);
  boot.change(/var definitions = dictionary.fixed.map\([\s\S]*?\n\}\)\);/,
    'var definitions = '+JSON.stringify(definitions)+';');
  boot.change('    catalog: expected.catalog','    segmentProof:'+JSON.stringify(key)+', catalog: expected.catalog');
  const host=editor(reader);
  const {change}=host;
  change('  const remaining = new Map(cached.experts);',`  const remaining = new Map(cached.experts);
  if(cached.segmentProof!==${JSON.stringify(key)}||!cached.catalog)throw Error('Missing verified row binding');
  const rowProofs=new Map();
  for(const [sourceNo,table] of ${JSON.stringify(tables)}.entries()){
    for(const [id,proof] of (${cursor})(table,${dictionary.width},sourceNo)){
      if(rowProofs.has(id))throw Error('Duplicate verification coordinate');
      rowProofs.set(id,proof);
    }
  }`);
  change('      const entry = { kind, stride, bytes: bytes2 };',`      const entry = { kind, stride, bytes: bytes2 };
      if(kind==='row')entry.proof=(${bindRows})(rowProofs,entries,shard,t.name,start,bytes2,stride,units);`);
  change('if (remaining.size) throw Error("Missing expert extent");',
    'if (remaining.size||rowProofs.size) throw Error("Missing indexed extent");');
  change("if(span.leaf)throw Error('Untyped expert read');",
    "if(span.leaf||span.proof)throw Error('Untyped indexed read');");
  change('next.start!==upper||next.leaf||','next.start!==upper||next.leaf||next.proof||');
  change('verificationBytes: verifier_default.bytes + verifier_default.bytes,',
    'verificationBytes: verifier_default.bytes + verifier_default.bytes + '+memory+',');
  change('  const movement = {',`  const movement = {
    rowProofBytes:0,rowProofHits:0,rowProofReads:0,rowProofGroups:0,`);
  change('    if (entry.known) movement.addressHits++;',`    if(part.rows){
      if(!equalKappa(key,part.expected))throw Error('Indexed row identity mismatch');
      movement.rowProofGroups++;
      if(entry.known)movement.rowProofHits++;
      else movement.rowProofBytes+=part.length;
    }
    if (entry.known) movement.addressHits++;`);
  change('      if (!part.target && entry.bytes',`      if(part.rows){
        (${projectRows})(part,arena.slotView(id,relative,part.length));
        return saturated;
      }
      if (!part.target && entry.bytes`);
  change('      sources += bytes2;',`      if(run.parts[0].rows)movement.rowProofReads+=bytes2;
      sources += bytes2;`);
  change('  async function transfer(blob, offset, size2, role) {',`  async function verifiedRows(blob,tensor,offsets,stride){
    const {runs,parts}=(${selectRows})(tensor,offsets,stride,slotBytes,
      key=>arena.kappa_probe(key)===PROBE_STATUS.L1_RING);
    const bytes=offsets.length*stride;
    debit('storageBytes',pages.workspaceBytes,bytes);
    await execute(blob,runs,bytes);
    return parts;
  }
  async function transfer(blob, offset, size2, role) {`);
  change('    if (!role) {\n      const length=end-offset;',`    if(role==='row'){
      const rows=await verifiedRows(blob,span,[offset],size2);
      delivered+=size2;paged[role]++;paged.bytes+=size2;
      return {buffer:rows.get(offset).target.buffer};
    }
    if (!role) {
      const length=end-offset;`);
  change('    const runs = [], parts = /* @__PURE__ */ new Map();',`    const runs = [];
    const parts = role==='row' ? await verifiedRows(blob,tensor,offsets,stride) : new Map();
    if(role!=='row'){`);
  change('    await execute(blob, runs, bytes2);','    await execute(blob, runs, bytes2);\n    }');
  return {startup:boot.result(),'weight-reader':host.result()};
}
export async function lower(){
  const {compiled:input,...binding}=await parent();
  const compiled=bind(input.startup,input['weight-reader']);
  const modules=Object.fromEntries(Object.entries(compiled).map(([name,text])=>[name,identity(text)]));
  return {compiled,...binding,modules,segments:catalog.key};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const previous=JSON.parse(readFileSync(join(root,'boundaries.json')));
  const {compiled,...binding}=await lower();
  for(const path of ['overlay','.build/ui/apps/chat'])for(const [name,text] of Object.entries(compiled)){
    const file=join(root,'examples/main',path,'src/lib/wllama',name+'.mjs');
    assert.equal(identity(readFileSync(file,'utf8')),previous.modules[name]);
    writeFileSync(file+'.next',text,{flag:'wx'});
    renameSync(file+'.next',file);
  }
  writeFileSync(join(root,'segments.json'),JSON.stringify(binding));
}
