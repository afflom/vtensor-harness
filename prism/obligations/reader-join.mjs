// Compute read/write conflicts over linear sites. The partitions are
// ordinary set differences, with no arithmetic independence inferred from
// disjoint indices. The guest works on words, not a bounded set of sites.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';

export function readerJoin({sites,issue,setup,borrow},difference){
  const domain=new Map(sites.map((s,i)=>[s,i]));
  assert(domain.size&&domain.size===sites.length);
  const words=Uint32Array.BYTES_PER_ELEMENT*8;
  function set(labels){
    assert.equal(new Set(labels).size,labels.length);
    const mask=new Uint32Array(Math.ceil(domain.size/words));
    for(const label of labels){
      assert(domain.has(label),'Undeclared site');
      const i=domain.get(label);
      mask[Math.floor(i/words)]|=1<<(i%words);
    }
    return mask;
  }
  function minus(a,b){
    return a.map((v,i)=>{
      const left=difference(v,b[i]);
      assert.equal(left,v&~b[i]);
      return left;
    });
  }
  const intersect=(a,b)=>minus(a,minus(a,b));
  const union=(a,b)=>a.map((v,i)=>v|b[i]);
  const members=a=>sites.filter((_,i)=>a[Math.floor(i/words)]&(1<<(i%words)));
  function access({read,write}){
    const r=set(read),w=set(write);
    assert.deepEqual(members(intersect(r,w)),[],'Ambiguous read and exclusive lease');
    return {r,w,all:union(r,w)};
  }
  const grant=access(issue);
  assert(grant.w.some(Boolean));
  function classify(effect){
    const a=access(effect);
    const conflict=union(intersect(a.w,grant.all),intersect(a.all,grant.w));
    const shared=intersect(a.r,grant.r);
    const independent=minus(a.all,grant.all);
    const unused=minus(set(sites),a.all);
    const parts=[conflict,shared,independent,unused].map(members);
    assert.deepEqual(parts.flat().sort(),[...sites].sort());
    return {wait:parts[0],shared:parts[1],independent:parts[2],unused:parts[3]};
  }
  const plan={start:classify(setup),replace:classify(borrow)};
  return {...plan,key:identity({sites,issue,setup,borrow,plan})};
}
