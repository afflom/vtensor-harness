// Lower the projection actually used by the rewritten file's index.
// The source-relative offset is the same value serialized by the writer.
import {support,lowerSupport} from './support.mjs';
import {validate} from '../../tools/extent-team/catalog.mjs';
import {product} from '../../src/prism/qwen.mjs';
import fixed from '../extent-team/catalog.json' with {type:'json'};
import layout from '../cover/layout.json' with {type:'json'};
import assert from 'node:assert/strict';

export function headers(original=layout,proof=fixed){
  assert.equal(original.root,product.root);
  assert.deepEqual(original.original.map(x=>x.size),product.shards.map(x=>x.bytes));
  const jobs=validate(proof);
  for(const [shard,{header,size,alignment}] of original.original.entries()){
    for(const n of [header,size,alignment])assert(Number.isSafeInteger(n)&&n>0);
    assert(header<size&&header%alignment===0);
    let cursor=0;
    for(const r of jobs.filter(j=>j.shard===shard).sort((a,b)=>a.start-b.start)){
      if(cursor>=header)break;
      assert.equal(r.start,cursor);
      cursor+=r.bytes;
    }
    assert(cursor>=header,'Missing fixed proof for header');
  }
  const relation=support({inputs:{source:'merged',origin:'merged',length:'width'},
    operators:{relative:{args:['merged','merged'],result:'offset',pure:true},
      locate:{args:['width','offset'],result:'file',pure:true}},
    expressions:{offset:['relative','source','origin'],start:['locate','length','offset']},
    roots:['offset','start']});
  const {lines,outputs}=lowerSupport(relation,['source','origin','length'],{
    relative:(s,o)=>s+' - '+o,locate:(h,p)=>h+' + '+p});
  const coordinate='(source,origin,length)=>{'+lines.join('')+'return ['+outputs+'];}';
  const binding={root:product.root,catalog:product.catalog,segmentProof:proof.parent,
    original:original.original,relation:relation.key};
  return {binding,coordinate};
}
