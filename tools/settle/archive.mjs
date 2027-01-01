// Run once on the verified predecessor before installing a successful image.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {bind} from './confirm.mjs';
import {current} from '../continuous/check-site.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import assert from 'node:assert/strict';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const read=path=>readFileSync(path,'utf8');
const root='settle';
const {selection:choice}=bind('prism/'+root);
assert.deepEqual(choice,JSON.parse(read('prism/'+root+'/selection.json')));
assert.equal(publishedWorker(),choice.control);
const site=current();
assert.equal(choice.promote,true);
assert.equal(choice.control,JSON.parse(read('prism/worker.json')).workerSha256);
const history={},updates={};
const stage=(path,next)=>{
  const current=read(path);
  assert.equal(git('hash-object',path),git('rev-parse','HEAD:'+path));
  history[path]={blob:git('rev-parse','HEAD:'+path),address:identity(current)};
  updates[path]=next;
};
for(const name of readdirSync('test').sort().filter(name=>name.endsWith('-receipt.test.mjs')||name==='delivery.test.mjs')){
  const path='test/'+name;
  const source=read(path);
  const match=source.match(/await verify\(('prism\/[\w-]+'|root),true\)/);
  if(!match)continue;
  const tag=match[1]==='root'?source.match(/const root=('prism\/[\w-]+');/)[1]:match[1];
  const dir=tag.slice("'prism/".length,-1);
  if(dir===root)continue;
  const verifier='tools/'+dir+'/verify.mjs';
  assert(source.includes('../'+verifier));
  const sealed=JSON.parse(read('prism/'+dir+'/site.json'));
  assert.deepEqual(sealed,site);
  stage(path,replace(source,match[0],"await verify("+match[1]+")").replace('the deployed reader','the previously deployed reader').replace('the selected Pages image','the previously selected Pages image'));
  stage(verifier,"import {predecessor} from '../"+root+"/history.mjs';\n"+
    replace(read(verifier),"files.map(path=>[path,identity(readFileSync(path,'utf8'))])",
      "files.map(path=>[path,predecessor(path)])"));
}
stage('test/pages.test.mjs',replace(read('test/pages.test.mjs'),"../prism/joins/lifecycle.json","../prism/"+root+"/lifecycle.json"));
// Bind the exact predecessor asset objects. Recheck their content even
// after the corresponding hashed paths have left the active site.
updates['prism/'+root+'/assets.json']=JSON.stringify(Object.fromEntries(
  Object.keys(site).map(path=>[path,git('rev-parse','HEAD:'+path)])),null,2)+'\n';
const manifest='prism/'+root+'/predecessor.json';
updates[manifest]=JSON.stringify(history,null,2)+'\n';
updates['tools/'+root+'/history.mjs']=replace(read('tools/joins/history.mjs'),'prism/joins/predecessor.json',manifest);
for(const [path,next] of Object.entries(updates))writeFileSync(path,next);
console.log(Object.keys(updates));
