// Specialize the sealed destination program at the disclosed transport
// frontier. The read relation and the peer proof protocol are unchanged.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {advance} from '../../prism/obligations/advance.mjs';

const url=new URL('../destination/lower.mjs?advance',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {base,lower};'};
}});
const prev=await import(url).finally(()=>hook.deregister());
export const {prior,worker}=prev;
export const plan=advance(prev.plan);
const metrics={'vtensor.proof.advance_bytes':'advanceBytes',
  'vtensor.proof.advance_jobs':'advanceJobs','vtensor.proof.advance_us':'advanceMicros',
  'vtensor.proof.reclaimed_bytes':'reclaimedBytes'};
export const fields={...prev.fields,...metrics};
export const extra={...prev.extra,...metrics};

export function ingress(){
  let s=prev.ingress();
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit('{prepare,claim,','{vacant,carry,prepare,claim,');
  edit('const grants=new Map();','const grants=new Map(),future=new Map();');
  // Derive both reservations from a single claim and retirement rule.
  const start=s.indexOf('        // The eviction callback');
  const body=s.slice(start,s.indexOf('        slots.pop();',start));
  edit(body,'        const grant=acquire(ptr,stride);\n');
  edit('grants.set(key,{ptr,offer,state});','grants.set(key,grant);');
  edit('        costs.operandReservedBytes+=stride;','');
  edit('  function reserve(keys,stride){',`  function acquire(ptr,stride){
`+body+`    costs.operandReservedBytes+=stride;
    return {ptr,offer,state};
  }
  function reserve(keys,stride){`);
  edit('    const slots=prepare(keys.size,stride);',`    for(const [key,g] of future)valid(keys.has(key)&&g.offer.bytes===stride&&g.target);
    for(const [key,g] of future){
      carry(g.offer,false);
      grants.set(key,g);
    }
    future.clear();
    if(grants.size===keys.size)return;
    const slots=prepare(keys.size-grants.size,stride);`);
  edit('      for(const key of keys){','      for(const key of keys){\n        if(grants.has(key))continue;');
  edit('  place.lend=(key,stride)=>{',`  place.advance=(key,stride)=>{
    valid(!grants.size&&!future.has(key));
    const ptr=vacant(stride);
    if(ptr===undefined)return;
    let grant;
    try{grant=acquire(ptr,stride);}catch(error){abandon(ptr);throw error;}
    carry(grant.offer,true);
    future.set(key,grant);
    return lend(future,key,stride);
  };
  place.withdraw=()=>{
    for(const {offer} of future.values()){
      carry(offer,false);
      discard(offer);
      costs.operandAbandonedBytes+=offer.bytes;
    }
    future.clear();
  };
  place.lend=(key,stride)=>lend(grants,key,stride);
  const lend=(grants,key,stride)=>{`);
  return s;
}

export function placement(s){
  s=replace(s,'let purchaseMicros=0','let reclaimedBytes=0,purchaseMicros=0');
  s=replace(s,'stats:()=>({purchaseMicros,','stats:()=>({reclaimedBytes,purchaseMicros,');
  return replace(s,'    prepare,release,',`    prepare,release,
    vacant(size,limit,used,exhausted){
      const admissible=`+plan.expression+`;
      const budget=used+size<=limit,vacancy=!!bestHole(size);
      const growth=!vacancy&&size<=room(limit);
      if(vacancy||growth){
        if(admissible(budget,vacancy,growth,false,false,false,false,false))
          return prepare(1,size,limit,exhausted)[0];
        return;
      }
      if(!exhausted.size)return;
      // Use the same provider order as prepare. Resolve only the
      // no-obligation prefix, before sacrificing any demanded interval.
      const victims=resolve(size,exhausted,true);
      if(victims?.length!==1)return;
      const [p]=victims;
      if(!admissible(budget,false,false,true,exhausted.has(p.block)&&p.block.seen,
          p.bytes===size,!p.pinned,p.immutable&&!p.block.hot&&!compare(quote(p),empty)))return;
      exhausted.delete(p.block);
      retire(victims);
      reclaimedBytes+=size;
      return prepare(1,size,limit,exhausted)[0];
    },`);
}
export function residency(s){
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit('const joins=[];','const writers=new Set();const joins=[];');
  edit('      if (p.block) layout.consumed(p.block);',
    '      if(writers.has(p))continue;\n      if (p.block) layout.consumed(p.block);');
  edit('locks.clear();}finally','locks.clear();for(const p of writers)locks.add(p);}finally');
  edit('transaction=ingress({prepare,claim,',`transaction=ingress({
        vacant:size=>layout.vacant(size,capacity,used,exhausted),
        carry(p,retain){
          if(!p.immutable||!locks.has(p)||!p.pinned||p.block.offer!==p||writers.has(p)===retain)
            throw Error('Invalid future writer');
          if(retain)writers.add(p);else writers.delete(p);
        },prepare,claim,`);
  return s;
}

export function team(s=prev.team()){
  s=replace(s,'destinationJobs:0',Object.values(metrics).filter(k=>k!=='reclaimedBytes').map(k=>k+':0,').join('')+'destinationJobs:0');
  s=replace(s,'stats.destinationJobs++;',`stats.destinationJobs++;
          if(!task.demand){
            stats.advanceBytes+=task.size;stats.advanceJobs++;stats.advanceMicros+=data.copy;
          }`);
  return replace(s,'?claim.place.lend(key,stride):undefined;',
    '?(demand?claim.place.lend(key,stride):claim.place.advance(key,stride)):undefined;');
}
export function transport(){
  let s=prev.transport();
  const edit=(a,b)=>{s=replace(s,a,b);};
  s=s.slice(0,s.indexOf('// Immutable transport'))+s.slice(s.indexOf('export function transport'));
  edit('let generation,started;','let generation,started,writer;');
  edit('team,view,sources){','team,view,sources,place){');
  edit('generation=source;started=', 'writer=place;generation=source;started=');
  edit('team.prepare(key,source.source,relative,stride);',
    'team.prepare(key,source.source,relative,stride,false,{issued:issued.has(key),witnessed:source.proofs.has(relative),place});');
  edit('  }\n  function match(source,spans){',`    writer?.withdraw();
    writer=undefined;
  }
  function match(source,spans){`);
  edit('if(!issued.size)generation=undefined;', 'if(!issued.size){generation=undefined;writer=undefined;}');
  edit("if('error' in result)throw result.error;",`if('error' in result)throw result.error;
    if(result.target){
      if(result.verified!==key||result.target.byteLength!==stride)throw Error('Unbound advanced proof');
      span.verified=result;
      return result.target;
    }`);
  return s;
}

export function lower(name,text){
  let s=prev.lower(name,text);
  if(name==='placement.mjs')return placement(s);
  if(name==='residency.mjs')return residency(s);
  if(name==='lanes.mjs')return team(s);
  if(name!=='gather.mjs')return s;
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit('team, ahead, heap) {','team, ahead, heap, reserve) {');
  edit('if(!ahead.match(generation,spans))await ahead.withdraw();',
       'if(!ahead.match(generation,spans))await ahead.withdraw();\n  reserve(frames);');
  edit('        reserve(response.frames);\n','');
  edit('leases.place,team,ahead,heap);','leases.place,team,ahead,heap,reserve);');
  edit('payloads,team,view,sources);','payloads,team,view,sources,leases.place);');
  // Join all writers before disposing either a future or an adopted lease,
  // including admission errors before the ordinary materialization barrier.
  edit('route, ranks) => {','route, ranks) => {\n    try {');
  edit('    try {\n      if (Array.isArray(response))','      if (Array.isArray(response))');
  edit('    } finally {\n      leases.finish();',`    } catch(error) {
      await ahead.withdraw();
      throw error;
    } finally {
      leases.finish();`);
  return s;
}
export function prelude(format){
  return prev.base.parent.bundle(format,{lower,modules(b){
    b.onLoad({filter:/\/tools\/pins\/ingress\.mjs$/},()=>({contents:ingress(),loader:'js'}));
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transport(),loader:'js'}));
  }});
}

