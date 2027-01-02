// An immutable file interval may serve several independently authenticated
// uses. A lease belongs to the backing buffer until the last view drains.
import {support,lowerSupport} from './support.mjs';

export function lifetime(){
  const inputs={left:'position',right:'position',admitted:'event',consumed:'event',at:'event'};
  const operators={
    distance:{args:['position','position'],result:'bytes',pure:true},
    active:{args:['event','event','event'],result:'predicate',pure:true},
    charge:{args:['predicate','bytes'],result:'bytes',pure:true}
  };
  const expressions={bytes:['distance','right','left'],held:['active','admitted','consumed','at'],
    occupancy:['charge','held','bytes']};
  const plan=support({inputs,operators,expressions,roots:['occupancy']});
  const {lines,outputs}=lowerSupport(plan,Object.keys(inputs),{
    distance:(a,b)=>a+'-'+b,active:(a,b,c)=>a+'<='+c+'&&'+c+'<='+b,charge:(p,n)=>p+'?'+n+':0'
  });
  return {key:plan.key,charge:Function(...Object.keys(inputs),lines.join('')+'return '+outputs[0]+';')};
}

// Only a closed, authorized set of physical reads belongs in this relation.
// A scheduler must supply one scope per independently evidenced frontier.
export function intervals(leaves,capacity){
  const index=x=>Number.isSafeInteger(x)&&x>=0;
  if(!index(capacity)||!capacity)throw Error('Invalid grant');
  const list=[...leaves].sort((x,y)=>x.start-y.start);
  const runs=[];
  for(const leaf of list){
    const {scope,start,end,at}=leaf;
    const previous=runs.at(-1);
    if(!scope||!index(start)||!index(end)||!index(at)||end<=start||end-start>capacity||
       start<previous?.end)throw Error('Unbound physical operand');
    if(previous&&scope===previous.scope&&previous.end===start&&end-previous.start<=capacity){
      previous.end=end;
      previous.open=Math.min(previous.open,at);
      previous.close=Math.max(previous.close,at);
      previous.parts.push(leaf);
    }else runs.push({scope,start,end,open:at,close:at,parts:[leaf]});
  }
  return runs;
}

export function footprint(runs,charge){
  const events=new Set(runs.flatMap(r=>r.parts.map(x=>x.at)));
  let backing=0,unconsumed=0;
  for(const at of events){
    let live=0,needed=0;
    for(const {start,end,open,close,parts} of runs){
      live+=charge(start,end,open,close,at);
      for(const part of parts)needed+=charge(part.start,part.end,open,part.at,at);
    }
    if(!Number.isSafeInteger(live)||needed>live)throw Error('Invalid live support');
    backing=Math.max(backing,live);
    unconsumed=Math.max(unconsumed,needed);
  }
  return {backing,unconsumed};
}

// In a prepare-only frontier the recipient drains all verified subviews
// before the next grant. No inference scratch or output may alias this credit.
export function cohorts(leaves,capacity){
  const runs=intervals(leaves,capacity),batches=[];
  for(const run of runs){
    let batch=batches.at(-1);
    const bytes=run.end-run.start;
    if(!batch||batch.bytes+bytes>capacity||batch.scope!==run.scope){
      batch={scope:run.scope,bytes:0,runs:[]};
      batches.push(batch);
    }
    batch.bytes+=bytes;
    batch.runs.push(run);
  }
  return batches;
}
