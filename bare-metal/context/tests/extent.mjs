import assert from 'node:assert/strict';
import {cover,meter,placement} from '../system/extent.mjs';

export function checkExtents(x) {
  const spec=x.readiness.operands;
  const ranks=[[],['activation'],['index'],['activation','selection'],['activation','guard']];
  const names=ranks.map((_,i)=>String(i));
  const needs=new Map(ranks.map((d,i)=>[names[i],[new Set(d)]]));
  const spans=[[9,10],[31,5],[0,6],[99,42],[73,2]].map(([a,b])=>[a,b,null,null,null,1,0]);
  const slots=[[1,2,3,4,5],[0,1,0,0,0]];
  const plan=(s=spec,ops=spans)=>placement(s,needs,names,slots,ops,8);
  assert.deepEqual(plan().union,[[1,5]]);
  assert.deepEqual(plan().ranges,[[1,4]]);
  for(const edit of [
    s=>s.free.push('guard'),s=>s.free.push('selection'),s=>s.free.push('index'),
    s=>s.free.pop(),s=>s.effects.reverse(),s=>s.effects.splice(2,1),
    s=>s.residency.reverse(),s=>s.until='request',s=>s.access='mutable',
    s=>s.identity='pointer',s=>s.skipVerification=true
  ]) {
    const bad=structuredClone(spec);
    edit(bad);
    assert.throws(()=>plan(bad),String(edit));
  }
  const broken=structuredClone(spans);
  broken[1][5]++;
  assert.throws(()=>plan(spec,broken),/unresolved family/);
  assert.throws(()=>cover([[Number.MAX_SAFE_INTEGER,1]],1));
  assert.throws(()=>cover([],0));
  const m=x.runtime.storage.measurement;
  for(const edit of [
    r=>r.scope='activation',r=>r.duration[2]='io',r=>r.duration[1]='bytes',
    r=>r.bounds.pop(),r=>r.rows.pop(),r=>r.rows[1][1].reverse(),
    r=>r.rows[0][2]='pages',r=>r.basis.reverse()
  ]) {
    const bad=structuredClone(m);
    edit(bad);
    assert.throws(()=>meter(bad),String(edit));
  }
  assert.equal(meter({...m,rows:m.rows.toReversed()}),meter(m));

  // Independently search all page subsets on a finite medium. Compare
  // both objective coordinates at every possible grant. Repeated and
  // reversed logical spans must not change any interval or acquisition.
  const count=m=>m.toString(2).replaceAll('0','').length;
  let cases=0;
  for(let domain=0;domain<256;domain++) {
    const ids=[...Array(8).keys()].filter(i=>domain&(1<<i));
    const ops=ids.map(i=>[i,1,null,null,null,1,0]);
    const rows=ops.map((_,i)=>[0,i+1,0,0,0]);
    const make=r=>placement(spec,needs,names,r,ops,1);
    const {ranges}=make(rows);
    assert.deepEqual(make([...rows.toReversed(),...rows]),make(rows));
    for(let cap=0;cap<=8;cap++) {
      let grant=0,reads=0;
      for(const [start,len] of ranges) {
        const n=Math.min(len,cap-count(grant));
        if(!n)break;
        grant|=((1<<n)-1)<<start;
        reads++;
      }
      assert.equal(grant&~domain,0);
      assert.equal(count(grant),Math.min(ids.length,cap));
      let best=Infinity;
      for(let mask=domain;;mask=(mask-1)&domain) {
        if(count(mask)===count(grant))best=Math.min(best,count(mask&~(mask<<1)));
        if(!mask)break;
      }
      assert.equal(reads,best);
      cases++;
    }
  }
  console.log('Verified',cases,'extent grants against exhaustive placement and read count');
}
