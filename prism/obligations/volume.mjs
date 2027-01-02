// Compile the physical placement supplied by the shared image linker.
// Each byte has one physical owner and one position in its logical source.
import {support,lowerSupport} from './support.mjs';

export function placement(){
  const inputs={base:'physical',offset:'relative',width:'length',source:'logical'};
  const operators={
    locate:{args:['physical','relative'],result:'physical',pure:true},
    advance:{args:['physical','length'],result:'physical',pure:true},
    successor:{args:['logical','length'],result:'logical',pure:true}
  };
  const expressions={start:['locate','base','offset'],end:['advance','start','width'],
    next:['successor','source','width']};
  return support({inputs,operators,expressions,roots:['start','end','next']});
}
const index=n=>Number.isSafeInteger(n)&&n>=0;
export function link(model,volume,graph){
  const plan=placement();
  const plus=(a,b)=>a+'+'+b;
  const {lines,outputs}=lowerSupport(plan,['base','offset','width','source'],
    {locate:plus,advance:plus,successor:plus});
  const place=Function('base','offset','width','source',lines.join('')+'return ['+outputs+'];');
  if(!model.root||volume.root!==model.root||![volume.start,volume.bytes,volume.size].every(index)||
     volume.start+volume.bytes>volume.size||!model.shards.length||
     graph.sources.length!==model.shards.length)throw Error('Invalid volume');
  const groups=model.shards.map(({sha256,bytes},i)=>{
    if(!sha256||sha256!==graph.sources[i]||!index(bytes))throw Error('Different source');
    return [];
  });
  let cursor=0;
  for(const [offset,i,source,width] of graph.regions){
    if(![offset,i,source,width].every(index)||!groups[i]||!width||cursor!==offset)
      throw Error('Invalid physical partition');
    const [start,end,next]=place(volume.start,offset,width,source);
    if(end>volume.size||next>model.shards[i].bytes)throw Error('Out of bounds');
    groups[i].push({source,start,end,next});
    cursor+=width;
  }
  if(cursor!==volume.bytes)throw Error('Incomplete volume');
  let headerBytes=0;
  const shards=groups.map((group,i)=>{
    if(!group.length)throw Error('Missing source');
    group.sort((a,b)=>a.source-b.source);
    const header=group[0].source,runs=[];
    let logical=header;
    for(const {source,start,end,next} of group){
      if(source!==logical)throw Error('Invalid logical partition');
      if(runs.at(-1)?.[1]===start)runs.at(-1)[1]=end;
      else runs.push([start,end]);
      logical=next;
    }
    if(logical!==model.shards[i].bytes)throw Error('Incomplete source');
    headerBytes+=header;
    if(!index(headerBytes))throw Error('Invalid header partition');
    return {header,runs};
  });
  return {relation:plan.key,volume,headerBytes,shards};
}
