// Factor a fully resolved stripe schedule into regular loops. Prove the
// proposed induction variables against every lane group before emitting it.
import {resolveLayout} from '../src/prism/grouped-layout.mjs';

function check(ok){if(!ok)throw Error('Irregular grouped stream');}
function whole(n){check(Number.isSafeInteger(n)&&n>0);return n;}
const first=(p,key)=>Math.min(...p.stripes.map(s=>s[key].byte));
const mask=n=>2**n-1;
function factorExpression(parts,offset,names){
  return parts.map(({byte,shift,bits,to})=>{
    let v=names.get(byte-offset);
    check(v!==undefined);
    if(shift)v='('+v+' >> '+shift+')';
    if(shift+bits<8)v='('+v+' & '+mask(bits)+')';
    if(to)v='('+v+' << '+to+')';
    return v;
  }).join(' | ');
}

export function compactAffine(){
  const a=resolveLayout('AffineFour'),b=resolveLayout('AffineFive');
  const start=a.factors[0].scale[0].byte;
  const count=a.factors.length,parts=whole(a.stripes.length/count);
  const split=whole(a.factors.findIndex(f=>f.scale.length!==a.factors[0].scale.length));
  const bits=a.stripes[0].low.bits,perByte=whole(8/bits);
  const factorBytes=whole(first(a,'low')-start),lowBytes=a.bytes-first(a,'low');
  const names=new Map();
  function factors(f,i){
    for(const entry of [...f.scale,...f.min]){
      const address=entry.byte-start-i;
      if(!names.has(address))names.set(address,'v'+names.size);
    }
    return '('+factorExpression(f.scale,start+i,names)+', '+factorExpression(f.min,start+i,names)+')';
  }
  const patterns=[factors(a.factors[0],0),factors(a.factors[split],0)];
  for(const p of [a,b]){
    check(p.width===a.width&&!p.bias&&!p.signed&&p.bytes-first(p,'low')===lowBytes);
    for(const [pos,s] of p.stripes.entries()){
      const g=Math.floor(pos/parts),j=pos%parts;
      check(s.factor===g&&factors(p.factors[g],g%split)===patterns[Number(g>=split)]);
      check(s.low.bits===bits&&s.low.byte===p.bytes-lowBytes+(Math.floor(g/perByte)*parts+j)*p.width&&
        s.low.shift===g%perByte*bits);
      if(p===b)check(s.high.bits===1&&s.high.byte===start+factorBytes+j*p.width&&s.high.shift===g);
      else check(!s.high);
    }
  }
  const bindings=[...names].map(([at,key])=>'let '+key+' = factors['+(at?at+' + ':'')+'i];');
  return `// ${a.address} ${b.address}
    const _: () = assert!(HALF_GROUP == ${a.width} && PARTS == ${a.stripes.length} && NIBBLE == ${bits});
    let (header, low) = w.split_at(w.len() - ${lowBytes});
    let (factors, high) = header[${start}..].split_at(${factorBytes});
    let low = low.as_chunks::<HALF_GROUP>().0;
    let high = high.as_chunks::<HALF_GROUP>().0;
    for g in 0..${count} {
        let i = g % ${split};
        ${bindings.join('\n        ')}
        let (s, m) = if g < ${split} { ${patterns[0]} } else { ${patterns[1]} };
        for j in 0..${parts} {
            let pos = g * ${parts} + j;
            let lo = lanes::load(&low[(g / ${perByte}) * ${parts} + j]);
            let hi = if HIGH { lanes::load(&high[j]) } else { lo };
            let decoded = lanes::extract(lo, (g % ${perByte}) * ${bits}, hi, g, HIGH as usize, 0);
            visit(pos, decoded, i16::from(s), m);
        }
    }`;
}

export function compactSigned(){
  const p=resolveLayout('SignedSix');
  const {width,stripes,bias,factors}=p;
  const bits=stripes[0].high.bits,lowBits=stripes[0].low.bits;
  const lowBytes=first(p,'high'),highBytes=whole(factors[0].scale[0].byte-lowBytes);
  const planes=whole(8/bits),period=whole(planes/(8/lowBits));
  const parts=whole(stripes.findIndex(s=>s.high.shift!==0));
  const count=whole(stripes.length/parts);
  for(const [pos,s] of stripes.entries()){
    const g=Math.floor(pos/parts),j=pos%parts,bank=Math.floor(g/planes),plane=g%planes;
    check(s.low.byte===((bank*period+plane%period)*parts+j)*width&&s.low.bits===lowBits&&
      s.low.shift===Math.floor(plane/period)*lowBits);
    check(s.high.byte===lowBytes+(bank*parts+j)*width&&s.high.bits===bits&&s.high.shift===plane*bits);
    const scale=factors[s.factor].scale;
    check(s.factor===pos&&scale.length===1&&scale[0].bits===8&&scale[0].byte===lowBytes+highBytes+pos);
  }
  return `// ${p.address}
    const _: () = assert!(HALF_GROUP == ${width} && PARTS == ${stripes.length} && NIBBLE == ${lowBits});
    let (low, tail) = w.split_at(${lowBytes});
    let (high, tail) = tail.split_at(${highBytes});
    let scales = &tail[..${factors.length}];
    let low = low.as_chunks::<HALF_GROUP>().0;
    let high = high.as_chunks::<HALF_GROUP>().0;
    for g in 0..${count} {
        let (bank, plane) = (g / ${planes}, g % ${planes});
        for j in 0..${parts} {
            let pos = g * ${parts} + j;
            let lo = lanes::load(&low[(bank * ${period} + plane % ${period}) * ${parts} + j]);
            let hi = lanes::load(&high[bank * ${parts} + j]);
            let decoded = lanes::extract(lo, plane / ${period} * ${lowBits}, hi, plane * ${bits}, ${bits}, ${bias});
            visit(pos, decoded, i16::from(scales[pos] as i8));
        }
    }`;
}
