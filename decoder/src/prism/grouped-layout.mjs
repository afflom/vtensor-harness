// GGUF K blocks, least significant coordinate first. An axis permutation
// changes the storage relation, never the order of the numerical reduction.
import {identity} from './intent.mjs';
import {reductionIdentity} from './contractions.mjs';

const axes={a:2,b:2,c:2,lane:32};
const affine={
  axes,scaleBits:6,span:32,bias:0,
  fields:[
    // quantity, first group, count, byte, low bit, width, destination bit
    ['scale',0,4,0,0,6,0],['min',0,4,4,0,6,0],
    ['scale',4,4,8,0,4,0],['scale',4,4,0,6,2,4],
    ['min',4,4,8,4,4,0],['min',4,4,4,6,2,4]
  ]
};
const header=[['d',16],['m',16],['factors',96]];
const low=['low',4,['a','lane','b','c']];
function immutable(value){
  if(value&&typeof value==='object'){
    for(const member of Object.values(value))immutable(member);
    Object.freeze(value);
  }
  return value;
}
export const layouts=immutable({
  AffineFour:{...affine,segments:[...header,low]},
  AffineFive:{...affine,segments:[...header,['high',1,['a','b','c','lane']],low]},
  SignedSix:{axes,scaleBits:8,span:16,bias:32,
    fields:[['scale',0,16,0,0,8,0]],
    segments:[['low',4,['b','lane','a','c']],['high',2,['a','b','lane','c']],
      ['factors',128],['d',16]]}
});

function requireRelation(ok){
  if(!ok)throw new Error('Incomplete or incompatible grouped bit relation');
}
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const sorted=values=>JSON.stringify([...values].sort());
const width=16; // lanes::Vector, shared by the SIMD128 and scalar adapters
export function resolveLayout(kind,spec=layouts[kind]){
  const expected=layouts[kind];
  requireRelation(Object.hasOwn(layouts,kind));
  const {axes,segments,fields,scaleBits,span,bias}=spec;
  const signed=expected.bias!==0;
  requireRelation(['scaleBits','span','bias'].every(k=>spec[k]===expected[k])&&
    sorted(Object.keys(axes))===sorted(Object.keys(expected.axes))&&
    Object.keys(axes).every(k=>axes[k]===expected.axes[k]));
  const count=Object.values(axes).reduce((a,b)=>a*b);
  const planes={},used=new Set();
  let bits=0;
  for(const [name,size,order] of segments){
    const declaration=expected.segments.find(([k])=>k===name);
    requireRelation(declaration&&declaration[1]===size&&!Object.hasOwn(planes,name)&&
      Boolean(order)===Boolean(declaration[2])&&bits%8===0);
    if(order)requireRelation(sorted(order)===sorted(Object.keys(axes)));
    planes[name]={start:bits,size,order};
    bits+=size*(order?count:1);
  }
  requireRelation(segments.length===expected.segments.length);
  function take(bit,n){
    requireRelation(integer(bit)&&n>0&&bit+n<=bits&&(bit%8)+n<=8);
    for(let i=bit;i<bit+n;i++){requireRelation(!used.has(i));used.add(i);}
    return {byte:Math.floor(bit/8),shift:bit%8,bits:n};
  }
  // The caller reads the two-byte scalars directly. Bind its interface too.
  const halves={};
  for(const name of signed?['d']:['d','m']){
    const {start,size}=planes[name];
    requireRelation(start===(signed?bits-size:name==='d'?0:size));
    for(let i=0;i<size;i+=8)take(start+i,8);
    halves[name]=start/8;
  }
  const factors=Array.from({length:count/span},()=>signed?{scale:[]}:{scale:[],min:[]});
  for(const [key,first,length,offset,shift,n,to] of fields){
    requireRelation([first,length,offset,shift,n,to].every(integer)&&length>0&&first+length<=factors.length&&
      (offset+length)*8<=planes.factors.size&&shift+n<=8&&to+n<=scaleBits);
    for(let i=0;i<length;i++){
      const f=factors[first+i];
      requireRelation(Object.hasOwn(f,key));
      f[key].push({...take(planes.factors.start+(offset+i)*8+shift,n),to});
    }
  }
  for(const f of factors)for(const parts of Object.values(f)){
    let next=0;
    for(const part of parts.sort((a,b)=>a.to-b.to)){
      requireRelation(next===part.to);
      next+=part.bits;
    }
    requireRelation(next===scaleBits);
  }
  function vector(base,{start,size,order}){
    let first;
    for(let i=0;i<width;i++){
      let index=base+i;
      const coordinates={};
      for(const axis of ['lane','a','b','c']){
        coordinates[axis]=index%axes[axis];
        index=Math.floor(index/axes[axis]);
      }
      const at=order.reduceRight((offset,k)=>offset*axes[k]+coordinates[k],0);
      const part=take(start+at*size,size);
      first??=part;
      requireRelation(part.byte===first.byte+i&&part.shift===first.shift);
    }
    return first;
  }
  const stripes=[];
  for(let base=0;base<count;base+=width){
    stripes.push({factor:Math.floor(base/span),low:vector(base,planes.low),
      ...(planes.high?{high:vector(base,planes.high)}:{})});
  }
  requireRelation(used.size===bits&&bits%8===0);
  const plan={bytes:bits/8,width,bias,halves,signed,factors,stripes};
  const address=identity({reductionIdentity,plan});
  // A bijection is necessary but does not by itself prove the GGUF mapping.
  if(spec!==expected)requireRelation(address===resolveLayout(kind).address);
  return immutable({...plan,address});
}
