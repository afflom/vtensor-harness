import {source as original,previousAssets} from '../shell/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {check,writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {verify} from '../linear-use/delivery.mjs';
import {replay} from '../image/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import authority from '../../prism/image/equivalence.json' with {type:'json'};
import local from '../../prism/image/chat.json' with {type:'json'};
import fixture from '../../prism/fresh-request.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import archive from '../../prism/package-source/predecessor.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function inspect(chat){
  assert.deepEqual(chat.certificate,local.certificate);
  assert.equal(chat.visible,local.visible);
  assert.equal(chat.offline,true);
  assert.equal(chat.released,true);
  for(const key of ['modelRequests','external'])assert.equal(chat[key],0);
  for(const key of ['requests','appCacheEntries'])assert(Number.isSafeInteger(chat[key])&&chat[key]>0);
  for(const key of ['appMs','activationMs','signatureMs','completionMs'])assert(Number.isFinite(chat[key])&&chat[key]>0);
  assert(chat.signatureMs<=chat.completionMs);
  const {otherEntries,scratch,emptyDirectories}=chat.storage;
  assert.equal(otherEntries,0);
  assert(Number.isSafeInteger(emptyDirectories)&&emptyDirectories>=0);
  assert(Array.isArray(scratch)&&scratch.every(n=>Number.isSafeInteger(n)&&n>=0));
}
export function assets(){
  const site=current();
  const base='_app/immutable';
  const sw=readFileSync('service-worker.js','utf8');
  const js=readdirSync(base,{recursive:true}).filter(name=>name.endsWith('.js')).sort();
  const markers=new Set([pin.catalog,'Open Prism folder','volume.mount','volume.detach','Duplicate Prism image input']);
  for(const name of js){
    const path=join(base,name);
    assert(sw.includes(path),path);
    const content=readFileSync(path);
    for(const key of markers)if(content.includes(key))markers.delete(key);
    site[path]=createHash('sha256').update(content).digest('hex');
  }
  assert.equal(markers.size,0,[...markers].join(', '));
  return site;
}
export async function plan(dir){
  const chat=read(dir,'chat');
  inspect(chat);
  const files=[...Object.keys(archive),'src/prism/package-source.mjs','test/browser-package-source.test.mjs',
    'test/browser-package-receipt.test.mjs',
    ...['archive.mjs','build.sh','chat.mjs','history.mjs','site.mjs','verify.mjs'].map(name=>'tools/package-source/'+name)];
  const steps=[];
  const add=(id,requires,data)=>steps.push({id,requires,payloadKappa:identity(data)});
  add('volume',[],{seal:replay('prism/image'),pin});
  add('continuity',[],{prior:await verify('prism/linear-use',true),archive});
  add('source',['volume','continuity'],files.map(file=>[file,original(file)]));
  add('application',['source'],previousAssets);
  add('stream',['application'],read(dir,'stream'));
  add('withdraw',['application'],read(dir,'withdraw'));
  add('grant',['application','volume'],{certificate:chat.certificate,activationMs:chat.activationMs});
  add('offline',['grant','stream'],{chat,fixture});
  add('release',['offline','withdraw'],{released:chat.released,storage:chat.storage});
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function validate(dir){
  const graph=await plan(dir);
  assert.deepEqual(graph,read(dir,'graph'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,out]=process.argv.slice(2);
  if(out)writeRecord(out,await plan(dir));
  else console.log(await validate(dir));
}
