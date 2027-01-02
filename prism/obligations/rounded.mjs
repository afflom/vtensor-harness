// Exact quotient of a nonnegative bounded word by an immutable divisor.
// The search is bounded by the target's word width. No search or table
// remains on the runtime path.
import assert from 'node:assert/strict';
import {support,lowerSupport} from './support.mjs';

export function nearest(n,d){
  const q=n/d,r=n%d;
  return q+BigInt(r+r>d||(r+r===d&&(q&1n)!==0n));
}
export function certificate(maximum,divisor,width){
  assert(width>0n&&maximum>=0n&&divisor>0n&&!(divisor&1n),'Invalid rounding domain');
  const limit=1n<<width;
  const bias=divisor/2n;
  const top=maximum+bias;
  assert(divisor<limit&&top<limit,'Rounding exceeds word');
  let shift=0n,odd=divisor;
  while(!(odd&1n)){odd>>=1n;shift++;}
  const high=top>>shift;
  for(let power=0n;power<width;power++){
    const scale=1n<<power;
    const multiplier=(scale+odd-1n)/odd;
    const error=multiplier*odd-scale;
    // high * error < scale implies an overestimate strictly below 1/odd.
    // The fractional part of any integer / odd is at most 1-1/odd.
    if(high*error>=scale)continue;
    assert(high*multiplier<limit,'Quotient product exceeds word');
    return {maximum,divisor,bias,shift,odd,high,power,multiplier,error};
  }
  throw Error('Unrealizable quotient');
}

// Bind every immutable divisor to the support of its own numerator.
// Quotient and midpoint equality consume the same biased word.
export function recurrence({unit,order,reduction,logarithm,width}){
  const limit=1n<<width;
  assert(unit>0n&&unit<limit&&logarithm>0n&&order>0n&&order*unit<limit);
  const inputs={r:'word',unit:'word'};
  const operators={},expressions={},bind={},stages=[];
  function step(id,operation,args,emit){
    operators[operation]={args:args.map(()=>'word'),result:'word',pure:true};
    expressions[id]=[operation,...args];
    bind[operation]=emit;
    return id;
  }
  function round(id,input,max,d){
    const proof=certificate(max,d,width);
    const {bias,shift,multiplier,power}=proof;
    stages.push(Object.fromEntries(Object.entries(proof).map(([k,v])=>[k,v.toString()])));
    const t=step(id+'biased','plus'+bias,[input],n=>n+' + '+bias+'u64');
    const q=step(id+'floor','floor'+d,[t],v=>'(('+v+' >> '+shift+') * '+multiplier+'u64) >> '+power);
    // Half-up overcounts exactly those ties whose upper result is odd.
    // q*d <= t, so testing the midpoint cannot overflow either.
    return step(id,'even'+d,[q,t],(z,v)=>z+' - (('+z+' & 1) & u64::from('+v+' == '+z+' * '+d+'u64))');
  }
  const residual=round('residual','r',logarithm,reduction);
  const cap=nearest(logarithm,reduction);
  let y='unit',bound=unit;
  for(let term=order;term>0n;term--){
    const numerator=step('product'+term,'multiply',[residual,y],(a,b)=>a+' * '+b);
    const q=round('ratio'+term,numerator,cap*bound,term*unit);
    y=step('sum'+term,'add',['unit',q],(a,b)=>a+' + '+b);
    bound=unit+nearest(cap*bound,term*unit);
    assert(bound<limit,'Sum exceeds word');
  }
  const plan=support({inputs,operators,expressions,roots:[y]});
  const {lines,outputs:[result]}=lowerSupport(plan,['r','UNIT'],bind);
  return {program:plan.key,stages,bound:String(bound),lines,result};
}
