// Price-independent necessary conditions for one traversal of a coordinate.
// Each consumer is a serial lane. The caller binds the coordinate, authority,
// clock domain and representation. This analysis grants no execution lease.
const check=ok=>{if(!ok)throw Error('Invalid traversal evidence');};
const count=n=>Number.isSafeInteger(n)&&n>=0;

// A greedy earliest deadline sweep gives the minimum number of points
// stabbing a family of half-open intervals. With uncertain clocks we price
// both the guaranteed interior and the relaxed envelope. Empty intervals
// cannot participate. A consumer cannot absorb its own subsequent visit.
function joins(events,start,end,inner,ceiling){
  const windows=[];
  for(const e of events){
    const a=e[start]+(inner?e.error:0),b=e[end]+(inner?0:e.error);
    if(e[start]<e[end]&&a<b)windows.push({a,b});
  }
  windows.sort((x,y)=>x.b-y.b);
  let deadline=-Infinity,saved=0;
  for(const {a,b} of windows){
    if(a<deadline)saved++;
    else deadline=b;
  }
  // A relaxed envelope may overlap a second visit on the same lane.
  // Cap its upper bound by the number of independent visits.
  return Math.min(saved,ceiling);
}

export function coincidence(demand){
  const domains=new Map();
  const total={requests:0,coordinates:0,common:0,visits:0,calibrations:0,
    beforeIssue:{certain:0,possible:0},beforeFirst:{certain:0,possible:0},
    afterIssue:{certain:0,possible:0},concurrentSpans:{certain:0,possible:0}};
  for(const e of demand){
    const {key,lane,ready,issue,first,last,error,calibrated}=e;
    check(typeof key==='string'&&key&&lane!=null&&typeof calibrated==='boolean'&&
      [ready,issue,error,issue+error].every(count)&&ready<=issue);
    if(calibrated)total.calibrations++;
    else check([first,last,last+error].every(count)&&issue<=first&&first<=last);
    let byLane=domains.get(key);
    if(!byLane)domains.set(key,byLane=new Map());
    if(!byLane.has(lane))byLane.set(lane,[]);
    byLane.get(lane).push(e);
    total.requests++;
  }
  total.coordinates=domains.size;
  for(const lanes of domains.values()){
    if(lanes.size<2)continue;
    total.common++;
    const events=[];
    let longest=0;
    for(const visits of lanes.values()){
      const active=visits.filter(e=>!e.calibrated).sort((a,b)=>a.ready-b.ready);
      // A lane cannot issue two overlapping tickets for the same key.
      for(let i=1;i<active.length;i++)check(active[i-1].last<=active[i].ready+active[i].error);
      longest=Math.max(longest,active.length);
      events.push(...active);
    }
    const ceiling=events.length-longest;
    total.visits+=ceiling;
    function stage(out,a,b){
      if(!ceiling)return;
      out.certain+=joins(events,a,b,true,ceiling);
      out.possible+=joins(events,a,b,false,ceiling);
    }
    stage(total.beforeIssue,'ready','issue');
    stage(total.beforeFirst,'ready','first');
    stage(total.afterIssue,'issue','first');
    stage(total.concurrentSpans,'first','last');
  }
  return total;
}
