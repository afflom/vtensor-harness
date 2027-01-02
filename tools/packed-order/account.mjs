// Report dynamic linear-memory instruction volumes separately from the
// provider's reader counters and from occupied storage. One property of
// a bulk copy contributes both a source read and a destination write.
import assert from 'node:assert/strict';
import {GGML_TYPES} from '../../src/packer/gguf-uorc-packer.mjs';
import {read,sources,graph} from '../headers/verify.mjs';
import {seal} from '../graph-cost/protocol.mjs';

export function account({modules,records},{sites},meter){
  assert.deepEqual(meter.modules,modules.map(m=>m.module));
  assert.equal(meter.visits.length,records.length);
  assert.equal(meter.sources.length,modules.length);
  for(const [i,source] of meter.sources.entries()){
    assert.deepEqual(Object.keys(source).sort(),Object.keys(sites).sort());
    for(const [name,{origin,observer}] of Object.entries(source)){
      for(const id of [origin,observer])assert.match(id,/^blake3:[0-9a-f]{64}$/);
      if(i===1)assert.equal(origin,sites[name].body);
    }
  }
  const {words}=read('prism/interleave','coordinates').relation;
  const sums={};
  let visits=0;
  for(const [i,{width,suffix,widths}] of records.entries()){
    const type=Object.values(GGML_TYPES).find(t=>'prism_'+t.name.toLowerCase()===suffix);
    assert(width%type.blockElements===0);
    const pair=meter.visits[i];
    assert.equal(pair.length,modules.length);
    for(const [arm,series] of pair.entries()){
      assert.equal(series.length,widths.length);
      for(const [j,sample] of series.entries()){
        const keys=Object.keys(sample);
        const access=['scalar_load','scalar_store','vector_load','vector_store'];
        assert(keys.every(k=>['load','store','copy','fill','shuffle','dot',...access].includes(k)));
        assert(Object.values(sample).every(x=>Number.isSafeInteger(x)&&x>=0));
        const {load,store,copy=0,fill=0,shuffle,dot}=sample;
        const calls=Object.fromEntries(access.map(k=>[k,sample[k]??0]));
        assert(calls.scalar_load+calls.vector_load>0&&calls.scalar_store+calls.vector_store>0);
        assert(load>0&&store>0&&shuffle>0);
        assert.equal(dot*words,width*(j+1));
        if(!modules[arm].stats[suffix].copies)assert.equal(copy,0);
        const scope=j?'shared':'single';
        const total=((sums[suffix]??={})[scope]??=[])[arm]??={};
        for(const [field,n] of Object.entries({read:load+copy,write:store+copy+fill,copy,fill,dot,shuffle,...calls})){
          total[field]=(total[field]??0)+n;
          assert(Number.isSafeInteger(total[field]));
        }
        visits++;
      }
    }
  }
  return {visits,sums};
}
export async function replay(dir,issue=false){
  const rows=read(dir,'rows'),linked=read(dir,'linked'),meter=read(dir,'meter');
  const totals=account(rows,linked,meter);
  const observer=sources(['tools/packed-order/meter.mjs','tools/packed-order/observe.mjs',
    'tools/packed-order/account.mjs','tools/packed-order/check.mjs','tools/coefficient-grant/rows.mjs',
    'tools/scaled/rows.mjs','tools/ready/lower.mjs','prism/interleave/coordinates.json']);
  const evidence=await seal(dir,'accounting',graph([
    ['trial',[],[read(dir,'permission'),read(dir,'protocol'),read(dir,'equivalence')]],
    ['modules',['trial'],[rows,linked]],
    ['observer',['modules'],observer],
    ['outputs',['modules'],rows.records.map(r=>r.widths)],
    ['visits',['observer','outputs'],meter],
    ['volume',['visits'],totals]
  ]),issue);
  return {evidence,...totals};
}
if(import.meta.main)console.log(JSON.stringify(await replay(process.argv[2],process.argv[3]==='issue')));
