import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {uses,demand} from '../native/residence/demand.mjs';
import {verify,validate} from '../tools/residence/verify.mjs';

test('selection depends on the bound axis and any full use covers shared storage',()=>{
  const file={sha256:'source',kappa:'sealed',bytes:18};
  const operands=[0,4,8,12].map((offset,i)=>({name:String(i),source:file.sha256,offset,bytes:4,
    address:identity({sha256:file.sha256,offset,bytes:4})}));
  const weights=new Map(operands.map(w=>[w.name,w]));
  const bind=(i,axis)=>uses({definition:'operation',plan:[
    {key:'read',sources:['coeff'],select:{from:axis,indices:'indices'}}],
    ports:[{key:'coeff',role:String(i),axes:['rows'],uses:[{key:'read'}]}]},weights);
  const selected=bind(0,'rows'),full=bind(0,'other');
  assert.equal(selected[0].selection,'indices');
  assert.equal(full[0].selection,null);
  const reads=[...selected,...bind(1,'other'),...bind(3,'other')];
  const resolve=(inputs,ops=operands)=>demand(ops,inputs,[file],new Set(['2']));
  assert.deepEqual(resolve(reads).parts[0].ranges,[[4,8],[12,16]]);
  assert.deepEqual(resolve([...reads,...full]).parts[0].ranges,[[0,8],[12,16]]);
  assert.throws(()=>resolve([...reads,...bind(2,'rows')]));
  assert.throws(()=>resolve(reads.slice(1)));
  assert.throws(()=>resolve(reads,operands.map(w=>({...w,bytes:w.bytes+1}))));
  const extra={name:'alias',source:file.sha256,offset:2,bytes:3,address:identity({sha256:file.sha256,offset:2,bytes:3})};
  assert.throws(()=>resolve([...reads,{address:extra.address,selection:null}],[...operands,extra]),/ownership/);
});

test('activation receipts bind full pages, the browser byte ledger and entire checkpoint',async()=>{
  const read=name=>JSON.parse(readFileSync('prism/residence/'+name+'.json'));
  const args=['demand','coverage','pairs'].map(read);
  validate(...args);
  for(const mutate of [
    ([p])=>p.parts[0].ranges.pop(),
    ([,c])=>c.costs.header.requested++,
    ([,,r])=>r[1].verified--,
    ([,,r])=>r[0].final.fullPagesBytes++,
    ([,,r])=>r[0].image=r[1].image
  ]){
    const changed=structuredClone(args);
    mutate(changed);
    assert.throws(()=>validate(...changed));
  }
  assert(await verify('prism/residence'));
});
