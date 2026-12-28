// Mathematical definitions are independent of the model, widths, physical
// strides and layer count. Only the adapters bind vector and scalar ports.
import {compileRows} from './row-algebra.mjs';
import {writeFileSync} from 'node:fs';

const x=['vector',0],y=['vector',1],width=['width'];
const scale=['scalar',0],value=['scalar',1],gain=['scalar',2];
const f=a=>['round',a],add=(a,b)=>f(['add',a,b]),mul=(a,b)=>f(['mul',a,b]);
const sum=a=>['sum32',a];
const squares=sum(mul(x,x));
const norm=(power,epsilon)=>mul(x,f(['div',1,['sqrt',add(power,epsilon)]]));
const rms=norm(f(['div',squares,width]),scale);
const exponential=f(['exp',f(['sub',x,['max32',x]])]);
const decayed=mul(x,scale);
const correction=mul(gain,f(['sub',value,sum(mul(y,decayed))]));
const score=mul(sum(mul(x,y)),scale);
const sigmoid=f(['div',1,['add',1,['exp',['neg',scale]]]]);

// The pivot update rescales the old accumulator on a rise. Otherwise
// the incoming term is weighted. Both folds retain ascending time order.
const wide=a=>f(['sum64',a]);
const selected=['gatherVector',0];
const scaled=mul(x,scale);
const oriented=mul(['sign',scaled],f(['sqrt',['max',['abs',scaled],value]]));
const onlineScore=mul(wide(mul(x,y)),scale);
const times=mul(x,scale);
const update=add(x,mul(y,scale));
const rise=add(times,y);
function projections(access){
  const left=[access,0],right=[access,1];
  return {
    add:add(left,right),multiply:mul(left,right),
    sum:sum(left),wideSum:wide(left),dot:sum(mul(left,right))
  };
}
const variants=Object.fromEntries(['strided','indexed'].flatMap(kind=>
  Object.entries(projections(kind+'Vector')).map(([name,expression])=>[kind+'_'+name,expression])));
export const laws={
  ...variants,
  causalDot:['mapRows',sum(mul(['rowVector',0],y))],
  route:f(['div',selected,sum(selected)]),
  wideRoute:f(['div',selected,['max',scale,wide(selected)]]),
  affineWeight:mul(x,add(y,scale)),tanh:f(['tanh',x]),
  signedRoot:oriented,
  gateProduct:mul(f(['div',1,['add',1,['exp',['neg',x]]]]),y),
  widenHalf:['halfVector',0],onlineScore,
  priorWeighted:rise,sampleWeighted:update,weightedAccumulate:update,
  massRise:add(mul(scale,value),1),massKeep:add(scale,value),
  normalizeMass:times,scale:times,divide:f(['div',x,scale]),
  add:add(x,y),multiply:mul(x,y),double:add(x,x),
  sum:sum(x),wideSum:wide(x),
  rms,weightedRms:mul(rms,add(y,value)),l2:norm(squares,scale),
  probabilities:f(['div',exponential,sum(exponential)]),
  delta:add(decayed,mul(y,correction)),
  attention:score,readout:score,
  dot:sum(mul(x,y)),sigmoid,
  softplus:f(['add',['max',scale,0],['log1p',['exp',['neg',['abs',scale]]]]])
};
if(import.meta.main)writeFileSync(new URL('../src/prism/rows.mjs',import.meta.url),compileRows(laws));
