import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import {verifyCover} from './compile.mjs';
import {barrier} from './barrier.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {validate} from '../extent-team/catalog.mjs';
import parts from '../../prism/extent-team/catalog.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import catalog from '../../prism/loader/catalog.json' with {type:'json'};

export function lower(compiled,layout,cover){
  const key=verifyCover(layout,cover);
  const bits=Uint8Array.BYTES_PER_ELEMENT*8;
  const bytes=Math.ceil(cover.binding.coordinates/bits);
  const modules={...compiled};
  function edit(name,before,after){modules[name]=replace(modules[name],before,after);}
  const reader='weight-reader';
  for(const k of ['startup',reader])assert.equal(identity(compiled[k]),prior.binding.modules[k]);
  edit('startup','var definitions = '+JSON.stringify(validate(parts))+';',
    'var definitions = '+JSON.stringify(cover.jobs)+';');
  edit('startup','segmentProof:"'+parts.parent+'"','preflightProof:"'+key+'"');
  edit(reader,'cached.segmentProof!=="'+parts.parent+'"','cached.preflightProof!=="'+key+'"');
  edit(reader,'verificationBytes: '+catalog.bytes+' +','verificationBytes: '+bytes+' + '+catalog.bytes+' +');
  edit(reader,'const fixed=weights===product.root',`const coverage=(${barrier})(${cover.binding.coordinates},${bits});
  const fixed=weights===product.root`);
  edit(reader,'if(found===id)return key(at+width);','if(found===id)return {index:mid,digest:key(at+width)};');
  edit(reader,`const {key,bytes,known}=await (expected===undefined?
      store.identify(blob,offset,length):store.issue(blob,offset,length,expected));`,
    `if(!expected)throw Error('Fixed frame outside verified directory');
  const {key,bytes,known}=await store.issue(blob,offset,length,expected.digest);
  coverage.issued(expected.index);`);
  edit(reader,'grant: submit,',`settleFixed(){
      coverage.received(failed);
      return ${cover.binding.joint};
    },
    grant(...args){coverage.require();return submit(...args);},`);
  const binding={...prior.binding,fixedProof:key,coverBytes:bytes,modules:{...prior.binding.modules,
    startup:identity(modules.startup),[reader]:identity(modules[reader])}};
  return {compiled:modules,binding};
}
export const load='await wllama.loadModel(weights, { ...plan.activation.options, readWeight: reader.send });';
export function application(server){
  return replace(server,load,load+'\n          op.bytes(reader.settleFixed());');
}
export function stage(build,dir){
  const read=name=>JSON.parse(readFileSync(join(dir,name+'.json')));
  const layout=read('layout'),cover=read('cover');
  const roots=['examples/main/overlay/src/lib/wllama','examples/main/.build/ui/apps/chat/src/lib/wllama'];
  const files=['startup','weight-reader'];
  const modules=Object.fromEntries(files.map(k=>[k,readFileSync(join(build,roots[0],k+'.mjs'),'utf8')]));
  const {compiled,binding}=lower(modules,layout,cover);
  for(const root of roots){
    for(const k of files){
      const file=join(build,root,k+'.mjs');
      assert.equal(readFileSync(file,'utf8'),modules[k]);
      writeFileSync(file,compiled[k]);
    }
  }
  const file=join(build,roots[1],'wllama-server.ts');
  writeFileSync(file,application(readFileSync(file,'utf8')));
  return binding;
}
if(import.meta.main)console.log(stage(...process.argv.slice(2)).fixedProof);
