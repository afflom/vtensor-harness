import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {replay as volume} from '../volume/verify.mjs';
import authority from '../../prism/volume/equivalence.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import reference from '../../prism/volume/stream.json' with {type:'json'};
import fixture from '../../prism/fresh-request.json' with {type:'json'};

const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file+'.json')));
export function plan(chat){
  const {certificate,visible,activationMs,appMs,signatureMs,completionMs,requests}=chat;
  assert.equal(certificate.catalog,pin.catalog);
  assert.match(certificate.headers,/^[0-9a-f]{64}$/);
  assert.deepEqual(certificate.sources,model.shards.map(({bytes,sha256})=>({bytes,sha256})));
  assert.equal(pin.volume.bytes+pin.headerBytes,certificate.sources.reduce((n,s)=>n+s.bytes,0));
  assert([activationMs,appMs,signatureMs,completionMs].every(t=>Number.isFinite(t)&&t>0));
  assert(signatureMs<=completionMs);
  assert(Number.isSafeInteger(requests)&&requests>0);
  for(const key of ['external','modelRequests','cacheEntries'])assert.equal(chat[key],0);
  assert.equal(chat.storage.otherEntries,0);
  assert(Array.isArray(chat.storage.scratch)&&chat.storage.scratch.every(n=>Number.isSafeInteger(n)&&n>=0));
  assert.equal(visible,reference.text.split('\n').find(line=>line.startsWith('lambda ')));
  const sources=['src/prism/cells.mjs','src/prism/image-source.mjs','test/browser-image.test.mjs',
    ...['build.sh','chat.mjs','pack.mjs','site.mjs','start.py','verify.mjs'].map(name=>'tools/image/'+name)];
  const steps=[];
  const add=(id,requires,payload)=>steps.push({id,requires,payloadKappa:identity(payload)});
  add('volume',[],{seal:volume('prism/volume'),pin});
  add('application',[],sources.map(file=>[file,identity(readFileSync(file,'utf8'))]));
  add('coverage',['volume','application'],certificate);
  add('execution',['application'],{worker:reference.worker,wasm:reference.wasmSha256});
  add('acquisition',['coverage','execution'],{appMs,activationMs});
  add('chat',['acquisition'],{fixture,chat});
  add('isolation',['chat'],{requests,external:chat.external,cache:chat.cacheEntries,opfs:chat.storage,
    model:chat.modelRequests});
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export function replay(dir){
  const graph=plan(read(dir,'chat'));
  assert.deepEqual(graph,read(dir,'graph'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='prepare')writeRecord(join(dir,'graph.json'),plan(read(dir,'chat')));
  else if(action==='issue')writeRecord(join(dir,'equivalence.json'),await issue(plan(read(dir,'chat'))));
  else console.log(replay(dir));
}
