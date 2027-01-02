import {cohorts} from './incidence.mjs';

// Partition a closed frontier at consumer boundaries. Partitioning earlier
// cannot help a future read cross a gap. Each suffix therefore has the same
// optimal subproblem, independent of which prefix delivered its predecessor.
// Minimize file requests, then the number of publication barriers. Neither
// objective makes a latency claim. The timed resolver compares both clocks.
export function partition(leaves,transport,available){
  if(!Number.isSafeInteger(available)||available<0)throw Error('Unbound placement');
  const points=[];
  for(const [i,x] of leaves.entries()){
    if(!Number.isSafeInteger(x.at)||x.at<0||x.scope!==leaves[0].scope||
       (i&&x.at<leaves[i-1].at))throw Error('Invalid causal order');
    if(!i||x.at!==leaves[i-1].at)points.push(i);
  }
  points.push(leaves.length);
  const n=points.length-1;
  const costs=new Array(n+1);
  costs[n]={requests:0,barriers:0};
  for(let i=n-1;i>=0;i--){
    let bytes=0;
    for(let j=i+1;j<=n;j++){
      for(let k=points[j-1];k<points[j];k++)bytes+=leaves[k].end-leaves[k].start;
      if(!Number.isSafeInteger(bytes)||bytes>available)break;
      const batch=cohorts(leaves.slice(points[i],points[j]),transport);
      const requests=batch.reduce((sum,b)=>sum+b.runs.length,costs[j].requests);
      const barriers=costs[j].barriers+1;
      const old=costs[i];
      if(!old||requests<old.requests||(requests===old.requests&&barriers<old.barriers))
        costs[i]={requests,barriers,next:j};
    }
    if(!costs[i])throw Error('Consumer exceeds placement grant');
  }
  const groups=[];
  for(let i=0;i<n;i=costs[i].next)groups.push(leaves.slice(points[i],points[costs[i].next]));
  return {groups,requests:costs[0].requests};
}
