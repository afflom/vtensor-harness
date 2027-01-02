import {join} from 'node:path';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {read,graph,sources,assess} from '../headers/verify.mjs';
import {compile} from './site.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {stalls} from '../residual/pressure.mjs';
import delivery from '../../prism/rounded/delivery.json' with {type:'json'};
import current from '../../prism/shell/compiled.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import fixture from '../../prism/image/chat.json' with {type:'json'};

const kinds=['whole','image'];
const order=kinds.concat(kinds.toReversed()).map((k,i)=>i+'-'+k);
const files=['prism/obligations/whole.mjs','src/prism/whole-source.mjs','tools/package-source/chat.mjs',
  'tools/headers/verify.mjs','tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs',
  ...['build.sh','site.mjs','verify-source.mjs','trial.mjs','run.sh','verify.mjs'].map(f=>'tools/whole/'+f)];
export async function verify(dir,mode){
  const get=k=>read(dir,k);
  function commit(key,value,when){
    const path=join(dir,key+'.json');
    if(mode===when&&!existsSync(path))writeRecord(path,value);
    assert.deepEqual(get(key),value);
  }
  async function seal(key,steps,when){
    const plan=graph(steps),path=join(dir,key+'.json');
    if(mode===when&&!existsSync(path))writeRecord(path,await issue(plan));
    return check(plan,get(key));
  }
  const app=get('compiled'),binding=get('whole'),audit=get('verified');
  const {layout,code}=compile();
  assert.deepEqual(binding.layout,layout);
  assert.equal(binding.code,code);
  assert.match(binding.server,/^blake3:[a-f0-9]{64}$/);
  assert.equal(app.key,current.key);
  assert.notEqual(app.address,current.address);
  assert.deepEqual(audit,{root:delivery.root,sources:delivery.certificate.sources});
  commit('order',order,'commit');
  const protocol=await seal('protocol',[
    ['sources',[],sources(files)],['inputs',[],[delivery,audit]],['placement',['sources','inputs'],binding],
    ['application',['placement'],[app,prior.worker,prior.wasmSha256]],
    ['comparison',['application'],order]],'commit');
  if(['check','commit'].includes(mode))return protocol;
  const rows=order.map((key,i)=>{
    const row=get(key),{kind,chat:c}=row;
    assert.equal(kind,key.split('-')[1]);
    assert.equal(row.address,app.address);
    assert.equal(c.visible,fixture.visible);
    assert(c.offline===true&&c.released===true&&c.external===0&&c.modelRequests===0);
    assert.equal(c.appCacheEntries,app.files);
    assert.equal(c.storage.otherEntries,0);
    assert.deepEqual(c.certificate,kind==='image'?delivery.certificate:audit);
    for(const k of ['rowMs','activationMs','appMs','signatureMs','completionMs'])
      assert(Number.isFinite(c[k])&&c[k]>0);
    assert(c.rowMs<=c.completionMs&&c.signatureMs<=c.completionMs);
    return {...row,arm:kind==='whole'?'candidate':'control',pressureMicros:stalls(row)};
  });
  const pairs=rows.map((_,i)=>i).filter(i=>!(i%kinds.length)).map(i=>assess(rows.slice(i,i+kinds.length)));
  const combined=assess(rows);
  const observed=Object.fromEntries([...pairs,combined].map(({observations},i)=>['block'+i,observations]));
  const result={pairs,combined,gate:compileGate(observed)(observed)};
  commit('decision',result,'issue');
  return seal('equivalence',[['admission',[],protocol],...rows.map((r,i)=>['trial'+i,['admission'],r]),
    ['settlement',rows.map((_,i)=>'trial'+i),result]],'issue');
}
if(import.meta.main)console.log(await verify(process.argv[2],process.argv[3]));
