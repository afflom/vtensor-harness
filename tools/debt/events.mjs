// Classify only future visits observed in this execution. Each consumed
// publication is one interchangeable realization of its original operand.
// A reread belongs to the last retired claim for that identity, once.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dictionary} from '../incidence/compile.mjs';
import trace from '../../prism/incidence/trace.json' with {type:'json'};

export function project(groups){
  const {keys}=dictionary(),alias=new Map();
  function address(k){
    if(!alias.has(k))alias.set(k,-alias.size-1);
    return alias.get(k);
  }
  return groups.map(({operands,reads,proofs,role,...row})=>{
    assert(['expert','row'].includes(role));
    const id=role==='expert'?k=>keys.get(k)+1:address;
    return {...row,role,operands:operands.map(id),reads:reads.map(id),proofs:proofs.map(id)};
  });
}
export function inspect(groups){
  const {records}=dictionary();
  const offers=new Map(),current=new Map(),last=new Map(),bids=[];
  let live=0,peak=0,retired=0,displaced=0,expert=0,published=0,failed=0;
  let borrowed=0,avoided=0,read=0,first=0,prepared=0,released=0,overlap=0,maxOverlap=0;
  const changes={offers:0,withPrepared:0,unmeasured:0,repriced:0,accepted:0,prevented:0,newlyEligible:0};
  const restore={preparation:0,other:0};
  const get=id=>{
    const p=offers.get(id);
    assert(p&&p.live);
    return p;
  };
  for(const [at,{trace:events,claims,operands,stride,role,reads,proofs}] of groups.entries()){
    if(role==='expert')assert.deepEqual(operands.map(x=>x-1),trace.rows[expert++].map(x=>x[0]));
    assert(['expert','row'].includes(role));
    for(const key of operands){
      assert(Number.isSafeInteger(key));
      if(role==='row')assert(key<0);
      else assert.equal(records[key-1].stride,stride);
    }
    assert.equal(operands.length,claims.length);
    assert(reads.every(k=>operands.includes(k))&&proofs.every(k=>reads.includes(k)));
    for(const values of [reads,proofs])assert.equal(values.length,new Set(values).size);
    assert(events&&claims.length);
    let bid,compare;
    for(const [op,id,x,y,list,victims] of events){
      if(op==='claim'){
        assert.equal(id,offers.size+1);assert.equal(typeof y,'boolean');
        assert(Number.isSafeInteger(x)&&x>0);
        offers.set(id,{id,bytes:x,immutable:y,live:true,at});
        live+=x;peak=Math.max(peak,live);continue;
      }
      if(op==='publish'||op==='abort'){
        const old=offers.get(id),rank=offers.get(x);
        assert(rank.bid&&rank.bid.source===old&&rank.pending);
        rank.pending=false;
        overlap-=rank.bytes;
        assert.equal(old.live,op==='abort');
        assert.equal(rank.live,op==='publish');
        assert.equal(current.get(old.key),old);
        if(op==='abort'){failed++;released+=rank.bytes;}
        else{
          rank.key=old.key;
          current.set(rank.key,rank);
          published++;
        }
        continue;
      }
      const p=get(id);
      if(op==='compare'){
        assert(!bid&&!compare&&x>0&&y>=0&&(list===null||list>=0)&&p.immutable&&!p.bid);
        const prepared=victims.map(get).some(v=>v.bid&&!v.pending);
        changes.offers++;
        if(prepared)changes.withPrepared++;
        if(list===null)changes.unmeasured++;else if(y!==list)changes.repriced++;
        if(x>y){
          changes.accepted++;
          compare={p,x,y,victims,prevented:list===null||x<=list};
          if(compare.prevented)changes.prevented++;
        }else if(list!==null&&x>list)changes.newlyEligible++;
      }else if(op==='retire'){
        assert(!p.retired&&!p.pending);
        if(bid){
          assert.equal(bid.victims[bid.count++],p);
          displaced+=p.bytes;
          p.displacer=bid;
        }
        p.retired=true;
        retired+=p.bytes;
        if(p.immutable){
          assert.equal(current.get(p.key),p);
          assert(!last.has(p.key));
          current.delete(p.key);last.set(p.key,p);
          if(p.bid)released+=p.bytes;
        }
      }else if(op==='end'){
        live-=p.bytes;p.live=false;
      }else if(op==='admit'){
        assert(!bid&&x>y&&y>=0&&p.immutable&&!p.bid);
        bid={source:p,saving:x,price:y,victims:list.map(get),count:0,hits:0,returned:0};
        assert(compare?.p===p&&x===compare.x&&y===compare.y);
        assert.deepEqual(compare.victims,list);
        bid.prevented=compare.prevented;
        compare=undefined;
        bids.push(bid);
      }else if(op==='writer'){
        assert.equal(bid.source,p);
        assert.equal(bid.count,bid.victims.length);
        const rank=get(x);
        assert(rank.immutable&&!rank.bid&&rank.at===at);
        rank.bid=bid;bid.rank=rank;rank.pending=true;
        overlap+=rank.bytes;maxOverlap=Math.max(maxOverlap,overlap);
        prepared+=rank.bytes;
        bid=undefined;
      }else throw Error('Unknown placement event');
    }
    assert(!bid&&!compare);
    for(const [i,id] of claims.entries()){
      const p=get(id),key=operands[i];
      assert(p.immutable&&!p.pending&&!p.retired);
      if(p.key===undefined){
        assert(!current.has(key)&&p.bytes===stride&&p.at===at);
        current.set(key,p);p.key=key;
        const retired=last.get(key);
        last.delete(key);
        if(role==='expert'){
          assert(reads.includes(key));
          assert.equal(proofs.includes(key),!retired);
          read+=stride;
          if(!retired)first+=stride;
          else if(retired.displacer){
            retired.displacer.returned+=stride;
            restore.preparation+=stride;
          }else restore.other+=stride;
        }
      }else{
        assert.equal(p.key,key);assert.equal(current.get(key),p);
        assert(!reads.includes(key));
        if(p.bid){p.bid.hits++;borrowed++;avoided+=stride;}
      }
    }
  }
  assert.equal(expert,trace.rows.length);
  assert.equal(overlap,0);
  assert.equal(restore.preparation+restore.other,read-first);
  function exposure(bids){
    const stats={claims:0,borrows:0,closedWithoutBorrow:0,openWithoutBorrow:0,
      displaced:0,returned:0,preparedVictims:0,retiredBeforeReuseBytes:0};
    for(const b of bids){
      assert(!b.rank.pending);
      stats.claims++;
      if(b.hits)stats.borrows+=b.hits;
      else if(b.rank.live)stats.openWithoutBorrow++;
      else {stats.closedWithoutBorrow++;stats.retiredBeforeReuseBytes+=b.rank.bytes;}
      for(const v of b.victims){
        stats.displaced+=v.bytes;
        if(v.bid)stats.preparedVictims++;
      }
      stats.returned+=b.returned;
    }
    return stats;
  }
  assert.equal(changes.accepted,published+failed);
  assert.equal(live,[...offers.values()].reduce((n,v)=>n+(v.live?v.bytes:0),0));
  const accepted=exposure(bids),prevented=exposure(bids.filter(b=>b.prevented));
  assert.equal(accepted.displaced,displaced);
  assert.equal(accepted.returned,restore.preparation);
  assert.equal(prevented.claims,changes.prevented);
  return {totals:{poolPeakBytes:peak,poolRetiredBytes:retired,rankDisplacedBytes:displaced,
    rankClaimBytes:prepared,rankReleaseBytes:released,rankPublishes:published,rankIncomplete:failed,
    rankHits:borrowed,rankSourceBytesAvoided:avoided,localBytes:read,localUniqueBytes:first},
    restore,maxOverlap,changes,accepted,prevented};
}
if(import.meta.main){
  const read=p=>JSON.parse(readFileSync(p));
  const file=process.argv[2];
  const report=inspect(project(read(file+'.events')));
  console.log(report);
  const {counters}=read(file);
  for(const [k,v] of Object.entries(report.totals))assert.equal(v,counters[k],k);
}
