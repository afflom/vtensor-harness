// Page observations are evidence about placement only. They confer neither
// a lease nor permission to bypass the consumer's checks.
import {support,lowerSupport} from './support.mjs';

export function backing(){
  const edge={args:['offset','offset'],result:'offset',pure:true};
  const inputs={start:'offset',end:'offset',left:'offset',right:'offset',before:'presence',after:'presence'};
  const operators={later:edge,earlier:edge,
    extent:{args:['offset','offset'],result:'bytes',pure:true},
    present:{args:['presence','bytes'],result:'bytes',pure:true},
    remaining:{args:['bytes','bytes'],result:'bytes',pure:true}};
  const expressions={low:['later','start','left'],high:['earlier','end','right'],
    bytes:['extent','high','low'],initial:['present','before','bytes'],final:['present','after','bytes'],
    retained:['present','after','initial'],lost:['remaining','initial','retained'],
    arrived:['remaining','final','retained'],missing:['remaining','bytes','initial'],
    absent:['remaining','missing','arrived']};
  const roots=['retained','lost','arrived','absent'];
  const plan=support({inputs,operators,expressions,roots});
  const diff=(a,b)=>a+'-'+b;
  const {lines,outputs}=lowerSupport(plan,Object.keys(inputs),{
    later:(a,b)=>'Math.max('+a+','+b+')',earlier:(a,b)=>'Math.min('+a+','+b+')',
    extent:diff,present:(a,b)=>a+'?'+b+':0',remaining:diff
  });
  const split=Function(...Object.keys(inputs),lines.join('')+'return ['+outputs+'];');
  const valid=x=>Number.isSafeInteger(x)&&x>=0;
  function partition(spans,size,page,before,after){
    if(!valid(size)||!size||!valid(page)||!page||
      before.length!==Math.ceil(size/page)||after.length!==before.length)
      throw Error('Unbound page geometry');
    const totals=roots.map(()=>0);
    let endOfUnion=0,bytes=0,pages=0,last=-1;
    for(const {start,end} of [...spans].sort((a,b)=>a.start-b.start)){
      if(!valid(start)||!valid(end)||end<=start||end>size)throw Error('Invalid backing interval');
      const from=Math.max(endOfUnion,start);
      if(from>=end)continue;
      bytes+=end-from;endOfUnion=end;
      for(let i=Math.floor(from/page);i<Math.ceil(end/page);i++){
        const a=before[i],b=after[i];
        if((a!==0&&a!==1)||(b!==0&&b!==1))throw Error('Unknown page state');
        const left=i*page,right=left+Math.min(page,size-left);
        const parts=split(from,end,left,right,a,b);
        for(let j=0;j<parts.length;j++)totals[j]+=parts[j];
        if(last!==i){pages++;last=i;}
      }
    }
    if(!totals.every(valid)||totals.reduce((a,b)=>a+b,0)!==bytes)throw Error('Backing partition mismatch');
    return {bytes,pages,...Object.fromEntries(roots.map((k,i)=>[k,totals[i]]))};
  }
  return {key:plan.key,partition};
}
