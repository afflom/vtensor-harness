import {checkPackage} from '../tools/image/check.mjs';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,symlinkSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,decide,read,runs} from '../tools/cover/decision.mjs';
import {replay} from '../tools/cover/verify.mjs';

const dir='prism/cover';
test('the sealed activation comparison binds every trial and both integrity barriers',async()=>{
  assert(await replay(dir));
});
test('a duplicated launch, changed score, uncharged proof or shifted physical byte disqualifies the comparison',()=>{
  const binding=read(dir,'binding'),cover=read(dir,'cover'),first=runs(dir,'initial');
  for(const alter of [
    g=>g.volume[3]=g.volume[0],
    g=>g.shards[0].scores[0][0]++,
    g=>g.shards[0].verificationBytes--,
    g=>g.volume[2].joint--,
    g=>g.volume[0].loaderBytes--,
    g=>g.shards[1].counters.routeMacs++,
    g=>g.volume[1].workers++,
    g=>g.volume[1].sourceBytes++
  ]){
    const groups=structuredClone(first);
    alter(groups);
    assert.throws(()=>assess(groups,binding,cover));
  }
  const second=runs(dir,'confirm');
  for(const r of second.volume)if(r.arm==='candidate')
    r.wallMs+=second.volume.filter(v=>v.arm==='control').reduce((n,v)=>n+v.wallMs,0);
  assert.equal(decide(first,second,binding,cover).gate.eligible,false);
});

test('the browser grant alone reconstructs the checkpoint and rejects a corrupt payload even with a local certificate',t=>{
  const hash=s=>createHash('sha256').update(s).digest('hex');
  const folder=mkdtempSync(join(tmpdir(),'browser-grant-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  const site=join(folder,'site'),image=join(folder,'prism.img');
  mkdirSync(site);
  const model={root:'fixture',shards:[{bytes:4,sha256:hash('ABCD')}]};
  const volume={root:model.root,bytes:3,size:4};
  const relation='fixture layout';
  const catalog=JSON.stringify({volume,relation,headers:hash('A'),shards:[{header:1,runs:[[2,4],[1,2]]}]});
  const pin={volume,relation,catalog:hash(catalog),catalogBytes:catalog.length,headerBytes:1};
  writeFileSync(join(site,'catalog.json'),catalog);
  writeFileSync(join(site,'headers.bin'),'A');
  writeFileSync(image,'!DBC');
  const verify=()=>checkPackage(folder,pin,model);
  const result=verify();
  assert.equal(result.logicalBytes,4);
  assert.equal(result.fileBytes,5+catalog.length);
  assert.deepEqual(result.certificate.sources,model.shards);
  writeFileSync(join(folder,'certificate.json'),JSON.stringify(result.certificate));
  writeFileSync(image,'!D?C');
  assert.throws(verify);
  writeFileSync(image,'!DBC');
  renameSync(image,image+'.outside');
  symlinkSync(image+'.outside',image);
  assert.throws(verify,/local regular file/);
});
