import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,renameSync,symlinkSync} from 'node:fs';
import {link} from '../prism/obligations/volume.mjs';
import {receive} from '../tools/image/stream.mjs';
import {checkBundle} from '../tools/image/check-bundle.mjs';
const sha=data=>createHash('sha256').update(data).digest('hex');
const bodies=['abxyz','uvw','c123'];
const model={root:'fixture',shards:bodies.map((body,i)=>({
  url:'https://example.org/'+i+'.gguf',bytes:body.length,sha256:sha(body)
}))};
const graph={sources:bodies.map(sha),regions:[[0,2,2,2],[2,0,2,1],[3,1,0,3],[6,2,1,1],[7,0,3,2]]};
const layout=Buffer.from(JSON.stringify(graph));
const volume={root:model.root,layout:sha(layout),start:4,bytes:9,size:18};
const plan=link(model,volume,graph);
const catalog=JSON.stringify({...plan,headers:sha('abc')});
const pin={root:model.root,volume,catalog:sha(catalog),catalogBytes:catalog.length,headerBytes:3,relation:plan.relation};
function temp(t){
  const path=mkdtempSync(join(tmpdir(),'prism-download-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
}
test('offline identity follows the application and verified operands across relocation',async t=>{
  const path=temp(t),dest=join(path,'built'),copy=join(path,'transferred');
  const result=await receive(dest,layout,s=>[Buffer.from(bodies[model.shards.indexOf(s)])],pin,model);
  const built=checkBundle(dest,pin,model);
  renameSync(dest,copy);
  const check=()=>checkBundle(copy,pin,model);
  writeFileSync(join(copy,'model/certificate.json'),'untrusted');
  const {program,key,...verified}=check();
  assert.deepEqual(verified,result);
  assert.match(program,/^blake3:[0-9a-f]{64}$/);
  assert.equal(key,built.key);
  for(const name of ['start.py','site/service-worker.js','site/config.json','model/site/catalog.json','model/prism.img']){
    const file=join(copy,name),bytes=readFileSync(file),changed=Buffer.from(bytes);
    changed[name==='model/prism.img'?volume.start:0]^=1;
    writeFileSync(file,changed);
    assert.throws(check);
    writeFileSync(file,bytes);
  }
  const extra=join(copy,'site/extra');
  writeFileSync(extra,'unlisted');
  assert.throws(check,/Application files differ/);
  rmSync(extra);
  symlinkSync('config.json',extra);
  assert.throws(check,/link or device/);
});
