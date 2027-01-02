// The caller is a member of both the numerical team and the proof team.
// A live peer can overlap the next numerical interval. Model distinct
// runnable positions, without equating those positions to elapsed time.
import {support,lowerSupport} from './support.mjs';

export function occupancy(){
  const op=(args,result)=>({args,result,pure:true});
  const definition=support({
    inputs:{width:'team',route:'leaves',owner:'shared',available:'host'},
    operators:{
      proof:op(['team','leaves'],'proof'),
      peers:op(['proof','shared'],'extra'),
      simultaneous:op(['team','extra'],'offered'),
      excess:op(['offered','host'],'pressure')
    },
    expressions:{active:['proof','width','route'],additional:['peers','active','owner'],
      demand:['simultaneous','width','additional'],overlap:['excess','demand','available']},
    roots:['active','additional','demand','overlap']
  });
  const {lines,outputs}=lowerSupport(definition,['width','route','owner','available'],{
    proof:(x,y)=>'Math.min('+x+','+y+')',peers:(x,y)=>x+'-'+y,
    simultaneous:(x,y)=>x+'+'+y,excess:(x,y)=>'Math.max(0,'+x+'-'+y+')'
  });
  return {key:definition.key,source:'(width,route,owner,available)=>{'+lines.join('')+'return ['+outputs+'];}'};
}

// A candidate endpoint of the feasible frontier. Choose the largest
// numerical team at minimum excess. The original wider grants remain
// alternatives. Only measured outcomes can authorize a change of provider.
export function endpoint(cost,available,route,limit){
  const valid=n=>Number.isSafeInteger(n)&&n>0;
  if(!valid(available)||!valid(route)||!valid(limit)||limit>available)
    throw Error('Invalid team domain');
  const owner=1; // The caller performs local verification.
  const first=owner+1; // The shared-memory contract requires n_threads > 1.
  if(limit<first)throw Error('Shared-memory team unavailable');
  const minimum=cost(first,route,owner,available)[3];
  let lower=first,upper=limit;
  while(lower<upper){
    const mid=lower+Math.ceil((upper-lower)/2);
    if(cost(mid,route,owner,available)[3]===minimum)lower=mid;
    else upper=mid-1;
  }
  return lower;
}
