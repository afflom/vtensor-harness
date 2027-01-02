// Follow the self-references of receipts bound to the former Pages shell.
// The new issuance binds both the archived and the successor verifiers.
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
const path='prism/package-source/predecessor.json';
assert(!existsSync(path));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const edges={},files=new Map();
const measured='tools/linear-use/delivery.mjs';
for(const file of [measured,...readdirSync('tools').sort().map(k=>'tools/'+k+'/verify.mjs')]){
  if(!existsSync(file))continue;
  const original=readFileSync(file,'utf8');
  if(file!==measured&&!original.includes('delivery(current(),'))continue;
  const blob=git('rev-parse','HEAD:'+file);
  assert.equal(git('hash-object',file),blob);
  edges[file]={blob,address:identity(original)};
  let s=replace(original,'path,identity(readFileSync(path,\'utf8\'))','path,source(path)');
  if(file===measured){
    s=replace(s,'await verifyDelivery(dir,live,sample','await verifyDelivery(dir,false,sample');
    s=replace(s,'  const steps=[];',`  if(live){
    assert.deepEqual(measurementSite(),site);
    const next=await verifyDelivery('prism/package-source',true,sample,compiled,binding,
      pass.prelude,pass.prelude,parent,['Unbound transport receipt','Unbound proof result']);
    for(const key of ['usage','text','request'])assert.deepEqual(next.stream[key],stream[key]);
  }
  const steps=[];`);
  }else s=replace(s,'delivery(current(),','delivery(measurementSite(),');
  files.set(file,"import {source,measurementSite} from '../package-source/history.mjs';\n"+s);
}
assert(files.has(measured));
writeFileSync(path,JSON.stringify(edges,null,2)+'\n',{flag:'wx'});
for(const [file,s] of files)writeFileSync(file,s);
