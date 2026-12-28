// The first listed axis changes fastest. A port lacking a free or bound
// axis has zero stride on it. An identity stride is not a broadcast.
import {rows} from './rows.mjs';

const check=ok=>{if(!ok)throw Error('Invalid indexed reduction');};
const valid=n=>Number.isSafeInteger(n)&&n>0;
function product(counts){
  let n=1;
  for(const x of counts){check(valid(x));n*=x;check(valid(n));}
  return n;
}

// Adjacent axes whose source strides agree form a single affine range.
// No coordinate table is proportional to the input or output cardinality.
function projection(shape,strides){
  const parts=[];
  let span=1;
  for(const [i,n] of shape.entries()){
    if(n===1)continue;
    const last=parts.at(-1),pitch=strides[i];
    if(last&&pitch===last.pitch*last.n)last.n*=n;
    else parts.push({pitch,span,n});
    span*=n;
  }
  const pitch=parts[0]?.pitch??0;
  const affine=parts.length<=1;
  const at=affine?i=>pitch*i:i=>{
    let offset=0;
    for(const p of parts)offset+=p.pitch*(Math.floor(i/p.span)%p.n);
    return offset;
  };
  return {affine,pitch,at};
}
export function bindIncidence(primitive,op,sources,size){
  const weighted=primitive==='reduceWeighted';
  const law=weighted?'dot':primitive==='mul'?'multiply':primitive;
  const {axes:free,reduction:bound}=op;
  const reduce=bound.length>0;
  check((reduce?['sum','wideSum','dot']:['add','multiply']).includes(law));
  const axes=[...free,...bound];
  check(new Set(axes).size===axes.length&&sources.length===(['sum','wideSum'].includes(law)?1:2));
  const sizes=axes.map(size),length=product(sizes.slice(0,free.length));
  const width=product(reduce?sizes.slice(free.length):sizes);
  const operands=sources.map(incidence=>{
    const strides=axes.map(()=>0);
    let span=1;
    for(const axis of incidence){
      const i=axes.indexOf(axis);
      check(i>=0&&strides[i]===0);
      strides[i]=span;
      span*=sizes[i];
      check(valid(span));
    }
    const lane=reduce?free.length:0;
    return {outer:projection(sizes.slice(0,lane),strides.slice(0,lane)),
      inner:projection(sizes.slice(lane),strides.slice(lane)),span};
  });
  const [a,b]=operands;
  const indexed=operands.some(p=>!p.inner.affine);
  const strided=!indexed&&operands.some(p=>p.inner.pitch!==1);
  const compute=rows[(indexed?'indexed_':strided?'strided_':'')+law];
  check(typeof compute==='function');
  const pitch=p=>indexed?p.inner.at:p.inner.pitch;
  const p=pitch(a),q=b&&pitch(b);
  function apply(inputs,target){
    check(inputs.length===operands.length&&inputs.every((x,i)=>x instanceof Float32Array&&x.length===operands[i].span));
    const [x,z]=inputs;
    const y=target??new Float32Array(length);
    check(y instanceof Float32Array&&y.length===length);
    if(!reduce)return indexed||strided?compute(width,x,0,p,z,0,q,y,0):compute(width,x,0,z,0,y,0);
    if(indexed||strided){
      if(b)for(let i=0;i<length;i++)y[i]=compute(width,x,a.outer.at(i),p,z,b.outer.at(i),q);
      else for(let i=0;i<length;i++)y[i]=compute(width,x,a.outer.at(i),p);
    }else{
      if(b)for(let i=0;i<length;i++)y[i]=compute(width,x,a.outer.at(i),z,b.outer.at(i));
      else for(let i=0;i<length;i++)y[i]=compute(width,x,a.outer.at(i));
    }
    return y;
  }
  return Object.freeze({width,length,compute,apply});
}
