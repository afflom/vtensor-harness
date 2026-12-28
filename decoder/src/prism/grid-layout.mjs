// Every field owns a consecutive range within each record. Counts follow
// from the logical lane span of a value. Coordinates are little endian.
import {identity} from './intent.mjs';
import {reductionIdentity} from './contractions.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

function check(ok){if(!ok)throw Error('Invalid signed grid relation');}
function freeze(x){
  if(x&&typeof x==='object'){
    for(const item of Object.values(x))freeze(item);
    Object.freeze(x);
  }
  return x;
}
const lanes=256,group=32,vector=4,signs=8;
const scale={span:lanes,fields:[['scale',lanes,16]]};
const codes={span:lanes,fields:[['magnitude',vector,8]]};
const odd=['factor',group,4];
export const definitions=freeze({
  Indexed:{parity:true,records:[scale,codes,
    {span:group,fields:[['orientation',signs,7],odd]}]},
  Explicit:{parity:false,records:[scale,codes,
    {span:lanes,fields:[['magnitude',vector,1,8]]},
    {span:lanes,fields:[['orientation',signs,8]]},
    {span:lanes,fields:[odd]}]}
});

const positive=n=>Number.isSafeInteger(n)&&n>0;
const length={scale:lanes,magnitude:vector,orientation:signs,factor:group};
export function indexGrid(spec){
  const {parity,records}=spec;
  check(typeof parity==='boolean'&&Array.isArray(records));
  const widths={scale:16,magnitude:parity?8:9,orientation:signs-Number(parity),factor:4};
  const fields=Object.fromEntries(Object.keys(length).map(k=>[k,[]]));
  let start=0;
  for(const {span,fields:parts} of records){
    check(positive(span)&&lanes%span===0&&Array.isArray(parts)&&parts.length);
    let bit=0;
    const terms=[];
    for(const [key,period,bits,to=0] of parts){
      check(Object.hasOwn(length,key)&&period===length[key]&&span%period===0&&
        positive(bits)&&Number.isSafeInteger(to)&&to>=0&&bits+to<=widths[key]);
      const term={start,span,bit,period,bits,to};
      bit+=bits*(span/period);
      terms.push(term);
      fields[key].push(term);
    }
    for(const term of terms)term.stride=bit;
    start+=bit*(lanes/span);
  }
  for(const [key,terms] of Object.entries(fields)){
    let next=0;
    for(const term of terms.sort((a,b)=>a.to-b.to)){
      check(term.to===next);
      next+=term.bits;
    }
    check(next===widths[key]);
  }
  check(start%8===0);
  const domain={lanes,group,vector,signs,parity,widths,multiplier:{offset:1,step:2},
    divisor:parity?vector:1};
  const math=identity({reductionIdentity,domain});
  const plan={domain,fields,bytes:start/8};
  return freeze({...plan,math,layout:identity(plan)});
}

export function location(term,lane){
  check(Number.isSafeInteger(lane)&&lane>=0&&lane<lanes);
  const {start,span,bit,period,bits,stride}=term;
  return start+Math.floor(lane/span)*stride+bit+Math.floor((lane%span)/period)*bits;
}

// The grid is an operand of the transformation. A code coordinate without
// its verified alphabet does not establish a contribution identity.
export function bindGrid(bytes,address,formats=definitions){
  check(bytes instanceof Uint8Array&&kappa(bytes)===address);
  let entries=0;
  const programs={};
  for(const [name,definition] of Object.entries(definitions)){
    const plan=indexGrid(formats[name]);
    check(plan.layout===indexGrid(definition).layout);
    programs[name]={...plan,base:entries};
    entries+=2**plan.domain.widths.magnitude;
  }
  const selectors=2**programs.Indexed.domain.widths.orientation;
  const offset=entries*vector;
  check(bytes.length===offset+selectors);
  for(const m of bytes.subarray(0,offset))check(m>0&&m<128);
  for(let i=0;i<selectors;i++){
    let parity=0;
    for(let k=i;k;k>>>=1)parity^=k&1;
    check(bytes[offset+i]===i+selectors*parity);
  }
  const binding=identity({address,programs});
  return freeze({address,programs,offset,binding});
}
