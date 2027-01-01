import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {coordinate} from './directory.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {viewAddress} from '../../src/prism/transport.mjs';
import {modelKappa} from '../../src/prism/admission.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {report} from '../placement/compare.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import parent from '../../prism/extent-team/lifecycle.json' with {type:'json'};
import observations from '../../prism/boundaries/observations.json' with {type:'json'};
import orders from '../../prism/extent-team/pairs.json' with {type:'json'};

export function compile(trace){
  const r=report(trace);
  assert.deepEqual(trace.modules,parent.binding.modules);
  assert(observations.length);
  for(const {next} of observations)assert.equal(r.order,next.order);
  assert.equal(r.exactFrames,r.frames);
  assert.equal(r.sourceBytes,orders[0].loaderBytes);
  assert.equal(r.forwardedBytes,r.delivered);
  assert.equal(trace.activation.modelKappa,modelKappa);
  assert.equal(trace.activation.weights,parent.weights);
  const {weights,worker,wasmSha256}=parent;
  const prefix=weights.slice(0,weights.indexOf(':')+1);
  const width=(weights.length-prefix.length)/2;
  assert(Number.isSafeInteger(width)&&width>0);
  const entries=new Map(),sources=new Map();
  for(const [id,offset,requested,length,,,,payload,view,name,size,role] of trace.layout){
    assert.equal(role,null);
    assert(typeof name==='string'&&name.length>0&&Number.isSafeInteger(size)&&size>=offset+length);
    assert.equal(view,viewAddress(payload,name,offset,requested,'weight',length));
    if(!sources.has(name))sources.set(name,[id,size]);
    assert.deepEqual(sources.get(name),[id,size]);
    const key=coordinate(identity,modelKappa,weights,name,size,offset,length);
    if(entries.has(key))assert.equal(entries.get(key),payload,'Conflicting fixed frame identities');
    entries.set(key,payload);
  }
  const parts=[...entries.keys()].sort().flatMap(key=>[key,entries.get(key)]).map(value=>{
    const bytes=Buffer.from(value.slice(prefix.length),'hex');
    assert.equal(bytes.length,width);
    assert.equal(prefix+bytes.toString('hex'),value);
    return bytes;
  });
  const data=Buffer.concat(parts);
  const binding={weights,modelKappa,worker,wasmSha256,fixedProof:parent.binding.fixedProof,
    layout:r.order,frames:r.frames,coordinates:entries.size,delivered:r.delivered,
    prefix,width,bytes:data.length,seal:kappa(data)};
  return {...binding,key:identity(binding),encoded:data.toString('base64')};
}
export function validate(record){
  const {key,encoded,...binding}=record;
  assert.equal(key,identity(binding));
  const data=Buffer.from(encoded,'base64');
  assert.equal(data.toString('base64'),encoded);
  assert.equal(data.length,record.bytes);
  assert.equal(record.bytes,record.width*2*record.coordinates);
  assert.equal(kappa(data),record.seal);
  for(const key of ['weights','worker','wasmSha256'])assert.deepEqual(record[key],parent[key]);
  assert.equal(record.modelKappa,modelKappa);
  assert.equal(record.fixedProof,parent.binding.fixedProof);
  const step=record.width*2;
  for(let i=step;i<data.length;i+=step)
    assert(Buffer.compare(data.subarray(i-step,i-step+record.width),data.subarray(i,i+record.width))<0);
  return record;
}
if(import.meta.main){
  const record=validate(compile(JSON.parse(readFileSync(process.argv[2]))));
  writeRecord(process.argv[3],record);
  console.log(record.key,record.frames,record.coordinates,record.bytes);
}
