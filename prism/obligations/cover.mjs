// Compose two contiguous encodings of an ordered byte domain. Source
// prefixes and alignment gaps never acquire coverage through a payload.
import {support,lowerSupport} from './support.mjs';
import {partition} from '../../tools/extent-team/partition.mjs';

const index=n=>Number.isSafeInteger(n)&&n>=0;
export function projection(){
  const inputs={cursor:'data',header:'file',offset:'file',length:'bytes'};
  const operators={
    relative:{args:['file','file'],result:'bytes',pure:true},
    advance:{args:['data','bytes'],result:'data',pure:true}
  };
  const expressions={delta:['relative','offset','header'],start:['advance','cursor','delta'],end:['advance','start','length']};
  const plan=support({inputs,operators,expressions,roots:['start','end']});
  const {lines,outputs}=lowerSupport(plan,Object.keys(inputs),{relative:(x,y)=>x+'-'+y,advance:(x,y)=>x+'+'+y});
  return {key:plan.key,locate:Function(...Object.keys(inputs),lines.join('')+'return ['+outputs+'];')};
}

export function difference(ranges,frames){
  let previous=0;
  const residual=[];
  const ordered=[...frames].sort(([x],[y])=>x-y);
  let at=0;
  for(const [start,limit] of ranges){
    if(!index(start)||!index(limit)||start>=limit||start<previous)throw Error('Invalid input support');
    let next=start;
    while(at<ordered.length&&ordered[at][0]<limit){
      const [a,b]=ordered[at++];
      if(!index(a)||!index(b)||a>=b||a<start||b>limit)throw Error('Unbound delivery');
      if(next<a)residual.push([next,a]);
      next=Math.max(next,b);
    }
    if(next<limit)residual.push([next,limit]);
    previous=limit;
  }
  if(at!==ordered.length)throw Error('Out-of-domain frame');
  return residual;
}

export function cover({original,output},fixed,requests,transfer){
  const {key,locate}=projection();
  function domain(parts){
    let cursor=0;
    return parts.map(({header,size,alignment})=>{
      if(![header,size,alignment].every(index)||!alignment||!header||header>=size||header%alignment)
        throw Error('Unbound encoding');
      const start=cursor,end=start+size-header;
      cursor=end+(alignment-(size-header)%alignment)%alignment;
      if(!index(cursor))throw Error('Overflowing encoding');
      return {start,end,next:cursor,header,size};
    });
  }
  const from=domain(original),to=domain(output);
  if(!from.length||from.length!==fixed.length||to.at(-1)?.end!==from.at(-1).next||
     to.some(s=>s.end!==s.next))throw Error('Unequal domains');
  const mapped=from.map(()=>[]);
  const seen=new Map();
  for(const [id,start,requested,length] of requests){
    const part=to[id];
    if(!part||![id,start,requested,length].every(index)||!length||length>requested||length>part.size-start)
      throw Error('Invalid frame');
    if(start+length<=part.header)continue;
    if(start<part.header)throw Error('Frame crosses rewritten metadata');
    const [a,b]=locate(part.start,part.header,start,length);
    const shard=from.findIndex(s=>a>=s.start&&b<=s.end);
    if(shard<0)throw Error('Incompatible source extent');
    const item=from[shard],offset=item.header+(a-item.start);
    const frame={id,start,length,shard,offset};
    const k=[id,start,length].join('/');
    if(!seen.has(k))mapped[shard].push([offset,offset+length]);
    seen.set(k,frame);
  }
  const gaps=fixed.map((ranges,i)=>{
    if(ranges[0]?.[0]!==0||ranges[0][1]<from[i].header||ranges.at(-1)[1]>from[i].size)
      throw Error('Unverified metadata');
    return difference(ranges,mapped[i]);
  });
  const jobs=gaps.flatMap((ranges,shard)=>partition(ranges,transfer).map(([start,end])=>({shard,start,bytes:end-start})));
  const sum=lists=>lists.flat().reduce((n,[a,b])=>n+b-a,0);
  const source=sum(fixed),preflight=sum(gaps),joint=source-preflight;
  const delivered=sum(mapped);
  if(!index(joint)||joint>delivered)throw Error('Invalid coverage accounting');
  return {key,frames:[...seen.values()],jobs,source,preflight,joint,delivered,overlap:delivered-joint};
}
