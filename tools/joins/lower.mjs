import {relations} from './relations.mjs';
// Lower the next admitted incidence through the same immutable transport
// and the same publication barrier as the preceding gather.
import {readFileSync} from 'node:fs';
import {prelude as original,replace,fields as inherited} from '../ready/lower.mjs';

import {extra} from './fields.mjs';
export const fields={...inherited,...extra};
export function lowerTransport(source,choices){
  const edit=(a,b)=>{source=replace(source,a,b);};
  edit('transportProducts:0','transportProducts:0,'+Object.values(extra).map(f=>f+':0').join(','));
  edit('offsets,stride,resident,team){','offsets,stride,resident,team,view,sources){');
  edit('const issued=new Map();','const issued=new Map(),costs=joinCosts(stats);');
  edit('if(!source||!route)return;',`costs.join(source,offsets,stride);
    if(!source||!route)return;
    const start=performance.now(),inputStride=stride;
    let columnsUsed=0;`);
  edit('const begin=', 'let begin=');
  edit('stats.transportColumns+=columns;', 'stats.transportColumns+=columns;columnsUsed+=columns;');
  edit('const jobs=[...issued.values()];','costs.abandon();const jobs=[...issued.values()];');
  edit('      stats.transportProducts++;',`      stats.transportProducts++;
      if(view?.operand){
        const coefficients=view.operand.width*view.operand.rows;
        stats.routeCoefficients+=coefficients;
        stats.routeMacs+=columns*coefficients;
        if(!Number.isSafeInteger(stats.routeMacs))throw Error('Invalid projection work');
      }`);
  edit('    const credit=',`    const demand=frontier(source,begin,stride,route,view,sources);
    if(!demand)return;
    const {sibling}=demand;
    ({source,begin,stride}=demand);
    const credit=`);
  edit('let outstanding=0;',`let outstanding=0,proofs=0;
    const targets=[],jobs=new Map();`);
  edit('outstanding+=stride;', 'outstanding+=stride;targets.push(source.start+i*stride);');
  edit('if(issued.has(key)||','if(jobs.has(key)||');
  edit('      if(!issued.size){',`      jobs.set(key,i);
      if(!source.proofs.has(i*stride))proofs++;
    }
    if(!jobs.size)return;
    const operand=view?.operand;
    let parallel=Math.min(source.spare,team.available(),proofs);
    const method=costs.choose({source,stride,offsets:targets,proofs,start,
      lanes:parallel,shape:[operand?.format,operand?.rows,operand?.width,
        inputStride,offsets.length,columnsUsed,source.capacity,jobs.size]});
    if(method==='inline')return;
    for(const [key,i] of jobs){
      if(!issued.size){`);
  edit('const inflight=team&&!source.proofs.has(relative)&&team.prepare(key,blob);',`const inflight=method==='prove'&&parallel>0&&!source.proofs.has(relative)&&team.prepare(key,blob);
      if(inflight)parallel--;`);
  edit('issued.set(key,{relative,stride,promise});',`issued.set(key,{relative,stride,promise,sibling});
      if(sibling)stats.siblingIssuedBytes+=stride;`);
  edit('stats.withdrawnBytes+=item.stride;', 'stats.withdrawnBytes+=item.stride;if(item.sibling)stats.siblingWithdrawnBytes+=item.stride;');
  edit('stats.joinedBytes+=stride;', 'stats.joinedBytes+=stride;if(job.sibling)stats.siblingJoinedBytes+=stride;');
  if(choices){
    const policy=choices.sibling===choices.suffix?String(choices.suffix):choices.sibling?'sibling':'!sibling';
    edit('    const method=costs.choose(',`    const scheduled=${policy};
    if(!scheduled)parallel=team.available();
    const method=scheduled?costs.choose(`);
    edit('source.capacity,jobs.size]});', "source.capacity,jobs.size]}):'prove';");
  }
  return "import {joinCosts} from '../../src/prism/join-cost.mjs';import {frontier} from '../../src/prism/route-frontier.mjs';\n"+source;
}
export function prelude(format,choices=relations()){
  return original(format,{
    modules(b){
      b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},({path})=>({
        contents:lowerTransport(readFileSync(path,'utf8'),choices),loader:'js'
      }));
    },
    lower(name,text){
      if(name==='lanes.mjs')return replace(text,'return {stats,admit,batch,stop,prepare};',
        'return {stats,admit,batch,stop,prepare,available:()=>lanes.reduce((n,l)=>n+Number(!l.pending),0)};');
      if(name!=='gather.mjs')return text;
      text=replace(text,'generation.capacity=response.capacity;',`generation.capacity=response.capacity;
        if(!Number.isSafeInteger(response.spare)||response.spare<0)throw Error('Invalid concurrent execution grant');
        generation.spare=response.spare;`);
      text=replace(text,'const view={group,index,prior,','const view={tensor,group,index,prior,');
      return replace(text,'ahead.extend(generation,route,offsets,stride,payloads,team);',
        'ahead.extend(generation,route,offsets,stride,payloads,team,view,sources);');
    }
  });
}
