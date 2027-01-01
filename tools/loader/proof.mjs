// Invert the published directory against a compact list of query coordinates.
// No demand is inferred from table order. The ordered view commitment was
// issued before this optimization and includes the original payloads.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {viewAddress} from '../../src/prism/transport.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {directory,coordinate} from './directory.mjs';
import {validate} from './catalog.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import history from '../../prism/boundaries/observations.json' with {type:'json'};
import record from '../../prism/loader/catalog.json' with {type:'json'};

export function evidence({layout}){
  const sources=[];
  const requests=layout.map(([id,start,requested,length,,,,,,name,size])=>{
    const source=[name,size];
    if(!sources[id])sources[id]=source;
    assert.deepEqual(sources[id],source);
    return [id,start,requested,length];
  });
  return {sources,requests};
}
export function verify({sources,requests},table=record){
  const get=directory(validate(table),kappa);
  const seen=new Set(),files=new Set();
  let delivered=0;
  const ordered=requests.map(([id,start,requested,length])=>{
    assert([id,start,requested,length].every(n=>Number.isSafeInteger(n)&&n>=0));
    const [name,size]=sources[id];
    assert(typeof name==='string'&&name.length&&Number.isSafeInteger(size));
    assert(length<=requested&&length<=size-start);
    const key=coordinate(identity,table.modelKappa,table.weights,name,size,start,length);
    const payload=get(key);
    assert(payload,'Missing fixed coordinate');
    const view=viewAddress(payload,name,start,requested,'weight',length);
    seen.add(key);files.add(name);
    delivered+=length;
    return [id,start,requested,length,payload,view];
  });
  assert.equal(seen.size,table.coordinates);
  assert.equal(files.size,sources.length);
  assert.equal(ordered.length,table.frames);
  assert.equal(delivered,table.delivered);
  assert.equal(identity(ordered),table.layout);
  assert(history.length);
  for(const {next} of history){
    assert.equal(table.layout,next.order);
    assert.equal(delivered,next.delivered);
    assert.equal(ordered.length,next.frames);
  }
  return table.layout;
}
if(import.meta.main){
  const read=file=>JSON.parse(readFileSync(file));
  const [control,candidate,file]=process.argv.slice(2);
  const a=read(control),b=read(candidate);
  assert.deepEqual(a.layout,b.layout);
  const proof=evidence(a);
  console.log(verify(proof));
  writeFileSync(file,JSON.stringify(proof)+'\n');
}
