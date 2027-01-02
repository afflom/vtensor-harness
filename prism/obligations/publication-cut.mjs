// An acceptance barrier waits for the maximum of the outstanding completion
// offsets. Quotient its dependencies by the facts observable at disclosure.
// The aggregate is sufficient for the declared subset-removal queries at fixed offsets.
import assert from 'node:assert/strict';
import {overlap} from './overlap.mjs';
import {support,lowerSupport} from './support.mjs';

export const classes={
  computed:{issued:true,witness:false,peer:true,computed:true},
  pending:{issued:true,witness:false,peer:true,computed:false},
  issued:{issued:true,witness:false,peer:false,computed:false},
  fresh:{issued:false,witness:false,peer:false,computed:false},
  restore:{issued:true,witness:true,peer:false,computed:false},
  reopen:{issued:false,witness:true,peer:false,computed:false}
};

export function publicationCut(manifest,difference){
  const {independent,read,service,barrier}=overlap(manifest,difference);
  const names=Object.keys(classes);
  // One nested maximum for every observable support. Emit only demanded
  // comparisons. Subexpressions shared by two queries occupy one slot.
  const effects=Object.fromEntries(names.map(k=>[k,[k]]));
  for(const fact of ['issued','witness','peer']){
    for(const enabled of [true,false]){
      const entries=names.filter(k=>classes[k][fact]===enabled);
      effects[fact+(enabled?'Yes':'No')]=entries;
    }
  }
  const inputs=Object.fromEntries(names.map(k=>[k,'offset']));
  const expressions={};
  function join(ids){
    return ids.reduce((a,b)=>{
      const name='join'+Object.keys(expressions).length;
      expressions[name]=['join',a,b];
      return name;
    });
  }
  const complete=join(names),roots=[complete];
  for(const [name,removed] of Object.entries(effects)){
    const id='omit'+name;
    expressions[id]=['expose',complete,join(names.filter(k=>!removed.includes(k)))];
    roots.push(id);
  }
  const plan=support({inputs,operators:{
    join:{args:['offset','offset'],result:'offset',pure:true},
    expose:{args:['offset','offset'],result:'duration',pure:true}
  },expressions,roots});
  const {lines,outputs}=lowerSupport(plan,names.map(k=>'t.'+k),{
    join:(a,b)=>'Math.max('+a+','+b+')',expose:(a,b)=>a+'-'+b
  });
  const sums=['span',...Object.keys(effects)].map((name,i)=>'stats.cut_'+name+'_us+='+outputs[i]+';');
  const classify=Object.entries(classes).map(([name,condition])=>{
    const tests=Object.entries(condition).map(([k,v])=>v?k:'!'+k).join('&&');
    return 'if('+tests+')return '+JSON.stringify(name)+';';
  }).join('\n');
  const body=lines.concat(sums).join('\n');
  return {independent,read,service,barrier,classes,effects,key:plan.key,body,classify};
}
