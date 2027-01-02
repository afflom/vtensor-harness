import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {assembly} from '../../prism/obligations/assembly.mjs';
import {assemblyDomain} from '../../src/prism/assembly.mjs';
import {replace} from '../ready/lower.mjs';
import reference from '../../prism/linear-use/lifecycle.json' with {type:'json'};

export function lower(original){
  const {key,cut}=assembly();
  const control=readFileSync('src/prism/volume.mjs','utf8');
  const region=control.slice(control.indexOf('  let position=0;'),control.indexOf('  signal?.throwIfAborted();\n  return blobs;'));
  assert(region.startsWith('  let position=0;')&&region.includes('file.slice(start,end)'));
  const volume='export const assembly=('+assemblyDomain+')('+cut+');\n'+
    replace(control,region,'  const blobs=assembly.grant(model,file,metadata,plan);\n');
  const parent=reference.binding;
  for(const [k,v] of Object.entries(original))assert.equal(identity(v),parent.modules[k]);
  let source=original.startup;
  const edit=(key,value)=>{source=replace(source,key,value);};
  edit('if(!(blob instanceof Blob)||blob.size','if(!assembly.accepts(blob)||blob.size');
  edit('async({source,start,bytes,kappa},signal)=>','async({source,start,bytes,kappa,prepare},signal)=>');
  edit('port.postMessage(part);','port.postMessage(part);\n      prepare?.();');
  edit('const demands=jobs.map(job=>({...job,source:blobs[job.shard]}));',
    'const {requests:demands,finish}=assembly.bind(blobs,jobs);');
  edit('return await resolve(demands,capacity,signal,(request,_,scope)=>verify(request,scope));',
    'const receipts=await resolve(demands,capacity,signal,(request,_,scope)=>verify(request,scope));\n      signal?.throwIfAborted();\n      return {receipts,mounted:finish()};');
  edit('const receipts=await pool(blobs,signal);','const {receipts,mounted}=await pool(blobs,signal);');
  edit('verifiedBytes: receipts.reduce','mounted, verifiedBytes: receipts.reduce');
  edit('const extents = await verifyExtents(blobs,','const {mounted,...extents} = await verifyExtents(blobs,');
  edit('open: async () => blobs, root','open: async () => mounted, root');
  const startup="import {assembly} from './volume.mjs';\n"+source;
  const compiled={...original,startup};
  const binding={...parent,assembly:key,modules:{...parent.modules,startup:identity(startup),volume:identity(volume)}};
  return {compiled,volume,binding};
}
export function stage(root){
  const base=join(root,'examples/main');
  const path=tree=>join(base,tree,'src/lib/wllama');
  const trees=['overlay','.build/ui/apps/chat'];
  const read=(tree,name)=>readFileSync(join(path(tree),name+'.mjs'),'utf8');
  const original=Object.fromEntries(['startup','weight-reader'].map(k=>[k,read(trees[0],k)]));
  const {compiled,volume,binding}=lower(original);
  for(const tree of trees){
    assert.equal(read(tree,'startup'),original.startup);
    writeFileSync(join(path(tree),'startup.mjs'),compiled.startup);
    writeFileSync(join(path(tree),'volume.mjs'),volume);
  }
  writeFileSync(join(root,'volume.mjs'),volume);
  return binding;
}
if(import.meta.main)console.log(identity(stage(process.argv[2])));
