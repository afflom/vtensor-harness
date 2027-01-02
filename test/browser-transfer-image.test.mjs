import assert from 'node:assert/strict';
import {test} from 'node:test';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {closeSync,ftruncateSync,mkdirSync,mkdtempSync,openSync,readSync,readdirSync,
  readFileSync,rmSync,writeFileSync,writeSync} from 'node:fs';
import {link} from '../prism/obligations/volume.mjs';
import {checkBundle} from '../tools/image/check-bundle.mjs';
import {transfer,transferPlan} from '../tools/image/transfer.mjs';
import {recover} from '../tools/image/recover.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
function fixture(t,start){
  const dir=mkdtempSync(join(tmpdir(),'prism-transfer-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=join(dir,'source'),target=join(dir,'target');
  mkdirSync(join(source,'site'),{recursive:true});
  const bodies=['A1234','B5678'];
  const model={root:'test',shards:bodies.map((s,i)=>({
    url:'https://example.org/'+i+'.gguf',bytes:s.length,sha256:sha(s)
  }))};
  const graph={sources:bodies.map(sha),regions:[[0,1,1,2],[2,0,3,2],[4,1,3,2],[6,0,1,2]]};
  const volume={root:model.root,start,bytes:8,size:start+10};
  const plan=link(model,volume,graph);
  const catalog=JSON.stringify({...plan,headers:sha('AB')});
  const pin={volume,relation:plan.relation,headerBytes:2,catalogBytes:catalog.length,catalog:sha(catalog)};
  writeFileSync(join(source,'site','headers.bin'),'AB');
  writeFileSync(join(source,'site','catalog.json'),catalog);
  writeFileSync(join(source,'certificate.json'),'untrusted');
  const file=join(source,'prism.img'),fd=openSync(file,'wx');
  try{
    ftruncateSync(fd,volume.size);
    const data=Buffer.from('!56347812??');
    assert.equal(writeSync(fd,data,0,data.length,start-1),data.length);
  }finally{closeSync(fd);}
  return {dir,source,target,file,pin,model};
}

test('export survives source removal and excludes unrelated bytes above the wasm32 address space',async t=>{
  const {source,target,pin,model}=fixture(t,2**32+1);
  t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected network access'));
  const result=transfer(source,target,pin,model);
  rmSync(source,{recursive:true});
  const folder=join(target,'model');
  const fd=openSync(join(folder,'prism.img'),'r');
  try{
    const sample=Buffer.alloc(11);
    assert.equal(readSync(fd,sample,0,sample.length,pin.volume.start-1),sample.length);
    assert.equal(sample.toString(),'\x0056347812\x00\x00');
  }finally{closeSync(fd);}
  assert.deepEqual(checkBundle(target,pin,model).certificate,result.certificate);
  assert.deepEqual((await recover(folder,undefined,pin,model)).map(s=>s.sha256),model.shards.map(s=>s.sha256));
  assert.deepEqual(readdirSync(folder).sort(),['certificate.json','prism.img','site']);
  assert.deepEqual(JSON.parse(readFileSync(join(folder,'certificate.json'))),result.certificate);
});

test('changed or incomplete projections cannot publish or replace an existing bundle',t=>{
  const {dir,source,target,file,pin,model}=fixture(t,4);
  const run=()=>transfer(source,target,pin,model);
  const fd=openSync(file,'r+');
  try{writeSync(fd,Buffer.from('X'),0,1,pin.volume.start);}finally{closeSync(fd);}
  assert.throws(run);
  assert.deepEqual(readdirSync(dir),['source']);
  writeFileSync(join(source,'site','headers.bin'),'BA');
  assert.throws(run,/digest mismatch/);
  assert.deepEqual(readdirSync(dir),['source']);
  mkdirSync(target);
  assert.throws(run,/already exists/);
  assert.deepEqual(readdirSync(target),[]);
});

test('physical coverage must be exact even when the directory digest agrees',t=>{
  const {source,pin,model}=fixture(t,4);
  const path=join(source,'site','catalog.json');
  const data=JSON.parse(readFileSync(path));
  data.shards[0].runs[0][0]--;
  const catalog=JSON.stringify(data);
  writeFileSync(path,catalog);
  assert.throws(()=>transferPlan(source,{...pin,catalogBytes:catalog.length,catalog:sha(catalog)},model),/partition/);
});

test('the production transfer plan and offline source run replay under Prism',async()=>{
  const {verify}=await import('../tools/image/transfer-evidence.mjs');
  const dir='prism/coefficient-stream';
  assert.equal(await verify(dir),JSON.parse(readFileSync(join(dir,'transfer.json'))).checkpoint.checkpointKappa);
});
