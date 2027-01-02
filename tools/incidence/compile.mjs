import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {lifetime,intervals,footprint,cohorts} from '../../prism/obligations/incidence.mjs';
import {inventory} from '../demand/mappings.mjs';
import catalog from '../../prism/experts.json' with {type:'json'};
import layout from '../../prism/tensor-layout.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import prior from '../../prism/volume/stream.json' with {type:'json'};
export const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));

export function dictionary(){
  assert.equal(layout.root,pin.root);
  const projections=new Map(layout.layout.filter(x=>x.projection).map(x=>[x.name,x.projection]));
  const {extents,widths}=inventory();
  const [prefix,digest]=catalog.root.split(':');
  const width=Buffer.from(digest,'hex').length,records=[],keys=new Map();
  for(const [file,shard] of catalog.shards.entries()){
    for(const {name,stride,start,leaves} of shard.entries){
      const table=Buffer.from(leaves,'base64');
      const projection=projections.get(name);
      assert(projection);
      for(let offset=0;offset<table.length;offset+=width){
        const key=prefix+':'+table.toString('hex',offset,offset+width),ordinal=offset/width;
        const id=records.length,from=start+ordinal*stride,end=from+stride;
        assert(!keys.has(key),'Ambiguous physical source');
        assert.deepEqual(extents[id],{file,from,end,id});
        assert.equal(widths[id],stride);
        keys.set(key,id);
        records.push({id,key,ordinal,stride,...projection});
      }
    }
  }
  assert.equal(records.length,extents.length);
  return {records,keys,extents};
}

// Rebind only once, using the same pin as the real browser. Public replay
// uses the derived operand intervals, never the physical image contents.
export function coordinates(folder){
  const input=readFileSync(join(folder,'site/catalog.json'));
  assert.equal(createHash('sha256').update(input).digest('hex'),pin.catalog);
  const {shards,volume,relation}=JSON.parse(input);
  assert.deepEqual(volume,pin.volume);
  assert.equal(relation,pin.relation);
  const parts=shards.map(({header,runs},i)=>{
    let cursor=header;
    const map=runs.map(([start,end])=>{
      const from=cursor;
      cursor+=end-start;
      return {start,from,end:cursor};
    });
    assert.equal(cursor,model.shards[i].bytes);
    return map;
  });
  const {records,extents}=dictionary();
  const spans=extents.map(({file,from,end,id})=>{
    const group=parts[file];
    let lo=0,hi=group.length;
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2);
      if(group[mid].end<=from)lo=mid+1;else hi=mid;
    }
    const run=group[lo];
    assert(run&&run.from<=from&&end<=run.end);
    return run.start+(from-run.from);
  });
  return compress(spans,records);
}

// Express maximal affine subsequences within a logical projection using
// their measured origin and pitch. Check every ordinal against the map.
function compress(spans,records){
  const rows=[];
  for(const [i,start] of spans.entries()){
    const prev=rows.at(-1);
    if(records[i].ordinal&&prev){
      if(prev.count===1)prev.pitch=start-prev.base;
      if(prev.base+prev.count*prev.pitch===start){prev.count++;continue;}
    }
    rows.push({count:1,base:start,pitch:0});
  }
  const record={pin:pin.catalog,rows};
  assert.deepEqual(expand(record,records),spans);
  return record;
}
function expand({pin:key,rows},records){
  assert.equal(key,pin.catalog);
  const spans=[],check=[];
  for(const {count,base,pitch} of rows){
    assert(Number.isSafeInteger(count)&&count>0&&count<=records.length-spans.length);
    assert(Number.isSafeInteger(pitch));
    for(let j=0;j<count;j++){
      const {ordinal,stride}=records[spans.length];
      const start=base+j*pitch,end=start+stride;
      assert((!j||ordinal>0)&&Number.isSafeInteger(start)&&Number.isSafeInteger(end));
      assert(start>=pin.volume.start&&end<=pin.volume.start+pin.volume.bytes);
      spans.push(start);
      check.push([start,end]);
    }
  }
  assert.equal(spans.length,records.length);
  let cursor=pin.volume.start;
  for(const [a,b] of check.sort(([x],[y])=>x-y)){assert(a>=cursor);cursor=b;}
  return spans;
}

export function encode({requests,costs}){
  const {keys,records}=dictionary();
  const rows=requests.map(({stride,operands,acquired,checked,capacity,residentBytes})=>{
    assert(residentBytes<=capacity&&capacity>0);
    assert.equal(new Set(operands).size,operands.length);
    assert.equal(new Set(acquired).size,acquired.length);
    assert.equal(new Set(checked).size,checked.length);
    assert(acquired.every(k=>operands.includes(k))&&checked.every(k=>acquired.includes(k)));
    return operands.map(k=>{
      const id=keys.get(k);
      assert.notEqual(id,undefined);
      assert.equal(records[id].stride,stride);
      return [id,acquired.includes(k)?(checked.includes(k)?'proof':'read'):'held'];
    });
  });
  const fields=['transportReservedBytes','transportPeakBytes','poolPeakBytes','poolCapacityBytes',
    'routeMacs','transportColumns','transportProducts','localBytes','localUniqueBytes','leafReads','proofJobs',
    'withdrawnBytes','transportWaitMicros','hashMicros','operandPlaceMicros'];
  const counts=Object.fromEntries(fields.map(k=>[k,costs[k]]));
  return {rows,counts};
}

export function resolve(trace,map,stream){
  const {records}=dictionary();
  const {rows,counts}=trace;
  for(const k of ['worker','wasmSha256','request','usage','text'])assert.deepEqual(stream[k],prior[k]);
  for(const n of Object.values(counts))assert(Number.isSafeInteger(n)&&n>=0);
  const limit=counts.transportReservedBytes;
  assert(limit>0&&counts.poolPeakBytes<=counts.poolCapacityBytes);
  assert.equal(counts.withdrawnBytes,0);
  const positions=expand(map,records);
  const families=[],verified=new Set();
  let family,stage,visits=0,reads=0,proofBytes=0,bytes=0,peak=0;
  for(const [at,group] of rows.entries()){
    assert(group.length);
    const head=records[group[0][0]];
    const {index,consumers}=head;
    if(!family||head.family!==family.name||index<stage.index){
      if(family)assert.equal(family.stages.length,family.consumers);
      family={name:head.family,consumers,stages:[],leaves:[]};
      families.push(family);stage=null;
    }
    if(!stage||index!==stage.index){
      assert.equal(index,family.stages.length);
      stage={index,ordinals:[]};
      family.stages.push(stage);
    }
    let load=0;
    for(const [id,state] of group){
      const r=records[id];
      assert(r&&r.family===family.name&&r.consumers===family.consumers&&r.index===stage.index);
      assert(!stage.ordinals.length||stage.ordinals.at(-1)<r.ordinal);
      stage.ordinals.push(r.ordinal);
      visits++;
      if(state==='proof'){
        assert(!verified.has(id));verified.add(id);proofBytes+=r.stride;
      }else assert(verified.has(id)&&['held','read'].includes(state));
      if(state==='held')continue;
      const start=positions[id];
      family.leaves.push({id,at,start,end:start+r.stride,scope:families.length,proof:state==='proof'});
      load+=r.stride;reads++;
    }
    bytes+=load;peak=Math.max(peak,load);
  }
  assert.equal(peak,counts.transportPeakBytes);
  assert.equal(peak,stream.transportPeakBytes);
  assert.equal(reads,counts.leafReads);
  assert.equal(bytes,counts.localBytes);
  assert.equal(bytes,stream.localBytes);
  assert.equal(verified.size,counts.proofJobs);
  assert.equal(proofBytes,counts.localUniqueBytes);
  assert.equal(visits,counts.transportProducts);
  const {key,charge}=lifetime();
  const results={program:key,groups:rows.length,families:families.length,visits,reads,bytes,proofBytes,
    sameGather:0,joined:0,backing:0,unconsumed:0,exceeds:0,tailExceeds:0,limit,
    batchPeak:0,batches:0,batchReads:0};
  const batches=[];
  for(const {stages,consumers,leaves} of families){
    assert.equal(stages.length,consumers);
    for(const s of stages)assert.deepEqual(s.ordinals,stages[0].ordinals);
    results.sameGather+=intervals(leaves.map(x=>({...x,scope:x.at+1})),limit).length;
    const combined=intervals(leaves,pin.volume.size);
    const {backing,unconsumed}=footprint(combined,charge);
    results.joined+=combined.length;
    results.backing=Math.max(results.backing,backing);
    results.unconsumed=Math.max(results.unconsumed,unconsumed);
    results.exceeds+=Number(backing>limit);
    results.tailExceeds+=Number(unconsumed>limit);
    for(const batch of cohorts(leaves,limit)){
      results.batchPeak=Math.max(results.batchPeak,batch.bytes);
      results.batches++;
      results.batchReads+=batch.runs.length;
      batches.push(batch);
    }
  }
  assert(results.batchPeak<=limit);
  results.execution=identity(batches);
  return {results,batches,records,families};
}

if(import.meta.main){
  const [out,folder]=process.argv.slice(2);
  const trace=encode(read(out,'observed')),map=coordinates(folder);
  const {results}=resolve(trace,map,read(out,'stream'));
  for(const [k,v] of Object.entries({map,results}))writeRecord(join(out,k+'.json'),v);
  writeFileSync(join(out,'trace.json'),JSON.stringify(trace)+'\n');
  console.log(results);
}

// Authorization for a closed replay is the exact set of acquired
// coordinates. No historical miss is a prediction about a new request.
export function prepare({families,records,results},counts,joined){
  const groups=[];
  for(const {leaves} of families){
    if(!leaves.length)continue;
    const frontiers=new Map();
    for(const leaf of leaves){
      const k=joined?leaf.scope:leaf.at;
      if(!frontiers.has(k))frontiers.set(k,[]);
      frontiers.get(k).push(leaf);
    }
    for(const scope of frontiers.values()){
      let to=0;
      const index=new Map();
      const uses=scope.map((leaf,i)=>{
        const {id,start,end,at}=leaf;
        index.set(leaf,i);
        const use={key:records[id].key,start,end,at,to};
        to+=end-start;
        return use;
      });
      const batches=cohorts(scope,results.limit).map(b=>b.runs.map(({start,end,parts})=>
        ({start,end,parts:parts.map(p=>index.get(p))})));
      groups.push({uses,batches});
    }
  }
  return {size:pin.volume.size,transport:results.limit,available:counts.poolCapacityBytes,groups};
}
