// Ordered numerical realization for the decoder conformance trials.
// Program order, operands, index substitution and state outputs come from
// lower(). No branch in the evaluator dispatches on model or tensor name.
import {identity} from './intent.mjs';
import {arithmetic} from './decoders.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

function check(ok,message){if(!ok)throw Error(message);}
const f=Math.fround;
const vector=(n,fn)=>Float32Array.from({length:n},(_,i)=>fn(i));
const product=xs=>xs.reduce((a,b)=>a*b,1);
const sum=(n,term)=>{
  let s=0;
  for(let i=0;i<n;i++)s=f(s+f(term(i)));
  return s;
};
const sigmoid=x=>f(1/(1+Math.exp(-x)));
const tag=format=>format==='BF16'?-1:format;
const maxWord=Uint32Array.of(-1)[0];
const positive=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>kappa(new Uint8Array(x.buffer,x.byteOffset,x.byteLength));

export function contractRows(wasm) {
  const {memory,row_bytes,prepare,input,project}=wasm;
  return function dot(w,x,ids){
    const [width,rows=1,units]=w.shape;
    const format=tag(w.format);
    check(w.shape.length<=3&&[width,rows].every(positive)&&width<=maxWord&&rows<=maxWord,
      'Invalid wasm32 matrix');
    check((units===undefined)===(ids==null),'Missing or spurious selection');
    const bytes=row_bytes(format,width)*rows;
    check(positive(bytes)&&bytes<=maxWord&&bytes===w.bytes/(units??1),'Invalid encoded matrix span');
    const count=ids?.length??1;
    check(positive(count) && (!ids||new Set(ids).size===count&&
      ids.every(i=>Number.isSafeInteger(i)&&i>=0&&i<units)),'Invalid selected rows');
    check(x.length===width||x.length===width*count,'Invalid dot input');
    const ptr=prepare(format,width,rows),start=input();
    const y=new Float32Array(count*rows);
    for(let s=0;s<count;s++){
      const block=w.read((ids?.[s]??0)*bytes,bytes);
      check(block.length===bytes,'Short weight read');
      new Uint8Array(memory.buffer,ptr,bytes).set(block);
      const a=x.length===width?0:s*width;
      new Float32Array(memory.buffer,start,width).set(x.subarray(a,a+width));
      y.set(new Float32Array(memory.buffer,project(format),rows),s*rows);
    }
    return y;
  };
}

function parameter(w){
  const n=product(w.shape),raw=w.read(0,w.bytes);
  const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
  if(w.format===0 && raw.length===4*n)return vector(n,i=>view.getFloat32(i*4,true));
  check(w.format==='BF16'&&raw.length===2*n,'Invalid scale representation');
  const bits=Uint32Array.from({length:n},(_,i)=>view.getUint16(i*2,true)<<16);
  return new Float32Array(bits.buffer);
}

// Each operand axis is either free, bound, or absent (broadcast). Compile
// one stride map per incidence. No implicit truncation or cyclic broadcast.
function strides(from,to,size){
  let pitch=1;
  const map=from.map(a=>{
    const i=to.indexOf(a);
    check(i>=0,'Unbound operand axis');
    const stride=pitch;
    pitch*=size(a);
    return [stride,size(a),product(to.slice(0,i).map(size))];
  });
  return i=>{
    let offset=0;
    for(const [stride,n,div] of map)offset+=stride*(Math.floor(i/div)%n);
    return offset;
  };
}

const primitives={
  dot:({dot,inputs:[w,x],selection})=>dot(w,x,selection),
  add:c=>pointwise(c,(a,b)=>a+b),
  mul:c=>pointwise(c,(a,b)=>a*b),
  sigmoid:({inputs:[x]})=>x.map(sigmoid),
  double:({inputs:[x]})=>x.map(v=>v+v),
  softplus:({inputs:[x]})=>x.map(v=>Math.max(v,0)+Math.log1p(Math.exp(-Math.abs(v)))),
  scale:({inputs:[x],attrs,config})=>x.map(v=>v*f(config[attrs.by])),
  view:({inputs:[x]})=>x,
  slice:({inputs:[x],attrs,config,length})=>{
    const start=attrs.after.reduce((n,a)=>n+config[a],0);
    check(Number.isSafeInteger(start)&&start>=0&&start+length<=x.length,'Invalid split');
    return x.subarray(start,start+length);
  },
  rms:c=>normalize(c,false),
  l2:c=>normalize(c,true),
  sum:c=>reduce(c,false),
  reduceWeighted:c=>reduce(c,true),
  softmax:({inputs:[x],shape:[width]})=>{
    const y=new Float32Array(x.length);
    for(let offset=0;offset<x.length;offset+=width){
      let high=-Infinity;
      for(let j=0;j<width;j++)high=Math.max(high,x[offset+j]);
      const total=sum(width,j=>y[offset+j]=f(Math.exp(f(x[offset+j]-high))));
      for(let j=0;j<width;j++)y[offset+j]/=total;
    }
    return y;
  },
  top:({inputs:[x],length})=>{
    check(length<=x.length,'Selection exceeds domain');
    return Uint32Array.from(x.keys()).sort((a,b)=>x[b]-x[a]||a-b).slice(0,length);
  },
  renormalize:({inputs:[x,ids]})=>{
    const total=sum(ids.length,i=>x[ids[i]]);
    return vector(ids.length,i=>x[ids[i]]/total);
  },
  rotary:({inputs:[x],position,config:{theta,d}})=>{
    if(!theta)return x;
    check(d%2===0,'Incomplete rotary pair');
    const y=new Float32Array(x.length);
    for(let j=0;j<d/2;j++){
      const angle=f(position*f(theta**(-2*j/d)));
      const c=f(Math.cos(angle)),s=f(Math.sin(angle));
      for(let i=j;i<x.length;i+=d){
        y[i]=f(x[i]*c)-f(x[i+d/2]*s);
        y[i+d/2]=f(x[i]*s)+f(x[i+d/2]*c);
      }
    }
    return y;
  },
  // Store each KV row only once. Grouped heads borrow views of that row.
  append:({inputs:[key,value],prior,position,config:{window,visible}})=>{
    const row={key,value,position};
    // A window contains references to the visible rows only. Full attention
    // can link to its predecessor without rebuilding the preceding prefix.
    if(!window)return {...row,prior};
    const rows=prior?prior.rows.slice(prior.rows.length-visible+1):[];
    rows.push(row);
    return {...row,rows};
  },
  keys:c=>visible(c,'key'),
  values:c=>visible(c,'value'),
  scaledDot:({inputs:[q,k],config:{d},length})=>{
    const scale=f(1/Math.sqrt(d));
    return vector(length,i=>{
      const head=Math.floor(i/k.count),key=k.at(i%k.count,head);
      return sum(d,j=>q[head*d+j]*key[j])*scale;
    });
  },
  conv:({inputs:[x,w],prior,config:{kernel,channels}})=>{
    check(prior.length===(kernel-1)*channels,'Invalid convolution history');
    return vector(channels,i=>sum(kernel,j=>(j===kernel-1?x[i]:prior[channels*j+i])*w[i*kernel+j]));
  },
  shift:({inputs:[x],prior})=>{
    const y=new Float32Array(prior.length);
    if(y.length){y.set(prior.subarray(x.length));y.set(x,y.length-x.length);}
    return y;
  },
  delta:({inputs:[k,v,g,b],prior,config:{heads,groups,d}})=>{
    const y=prior.slice();
    for(let h=0;h<heads;h++){
      const decay=f(Math.exp(g[h])),base=(h%groups)*d;
      for(let i=h*d;i<(h+1)*d;i++){
        const offset=i*d;
        for(let j=0;j<d;j++)y[offset+j]*=decay;
        const error=f(v[i]-sum(d,j=>k[base+j]*y[offset+j]));
        const correction=f(b[h]*error);
        for(let j=0;j<d;j++)y[offset+j]+=f(k[base+j]*correction);
      }
    }
    return y;
  },
  readout:({inputs:[state,q],config:{groups,d},length})=>{
    const scale=f(1/Math.sqrt(d));
    return vector(length,i=>{
      const base=(Math.floor(i/d)%groups)*d;
      return sum(d,j=>state[i*d+j]*q[base+j])*scale;
    });
  },
};
function normalize({inputs:[x,w],attrs,config,shape:[n]},l2){
  const y=new Float32Array(x.length);
  const eps=config[attrs.epsilon];
  check(eps>0&&(!w||w.length===n),'Invalid normalization');
  for(let offset=0;offset<x.length;offset+=n){
    const square=sum(n,i=>x[offset+i]*x[offset+i]);
    const scale=f(1/Math.sqrt(f((l2?square:f(square/n))+eps)));
    for(let i=0;i<n;i++){
      const factor=w?f(w[i]+Number(!!attrs.centered)):1;
      y[offset+i]=f(x[offset+i]*scale)*factor;
    }
  }
  return y;
}
function visible({inputs:[node],config:{groups,heads,d,visible}},which){
  const rows=new Array(visible);
  for(let i=visible-1;i>=0;i--){
    const row=node?.rows?node.rows[i]:node;
    check(row&&row[which].length===d*groups,'Missing visible state');
    rows[i]=row[which];
    if(!node.rows)node=node.prior;
  }
  return {count:visible,at(i,head){
    const start=Math.floor(head*groups/heads)*d;
    return rows[i].subarray(start,start+d);
  }};
}
function pointwise({inputs,indices,length},combine){
  return vector(length,i=>combine(inputs[0][indices[0](i)],inputs[1][indices[1](i)]));
}
function reduce({length,inputs,indices,op,size},weighted){
  const n=product(op.reduction.map(size));
  return vector(length,i=>sum(n,j=>{
    const k=i+j*length;
    const a=inputs[0].at && !ArrayBuffer.isView(inputs[0]) ?
      inputs[0].at(j,Math.floor(i/size(op.axes[0])))[i%size(op.axes[0])]:inputs[0][indices[0](k)];
    return weighted?a*inputs[1][indices[1](k)]:a;
  }));
}

export function bindTransition(description,parameters,operands){
  const {program,axes,labels}=description;
  const names=program.axisOrder.map(i=>axes[i]);
  const config=Object.freeze({...parameters,initial:Object.freeze([...parameters.initial])});
  check(config.initial.length===program.inputs.length&&
    config.initial.every(n=>n===null||Number.isSafeInteger(n)&&n>=0),'Invalid state dimensions');
  check(config.window==null||positive(config.window),'Invalid visibility window');
  check(operands.size===program.ports.length,'Incomplete physical binding');
  const family=program.family();
  const resources=new Map();
  const dims=new Map(program.inputs.map(a=>[a.key,a.axes]));
  for(const p of program.ports){
    const w=operands.get(p.role);
    check(w&&w.shape.every((n,i)=>n===config[names[p.axes[i]]]),'Inconsistent parameter '+p.role);
    family.bind(p.index,w.shape,w.format,{address:w.address,extents:w.shape,offset:w.shape.map(()=>0)});
    resources.set(p.key,Object.freeze({...w,shape:Object.freeze([...w.shape])}));
    dims.set(p.key,p.axes);
  }
  const plan=family.resolve();
  const binding=identity({definition:program.definition,parameters:config,
    weights:family.finish().map(w=>[w.physical.address,w.shape,w.format])});
  const executable=plan.map(({op,dependencies,selection,state},i)=>{
    const {primitive,attrs,arithmetic:profile}=JSON.parse(op.meaning);
    check(profile===arithmetic&&Object.hasOwn(primitives,primitive),'Unavailable arithmetic');
    const sources=op.sources.map(key=>dims.get(key));
    dims.set(op.key,op.axes);
    return {op,primitive,attrs,sources,dependencies,selection,state,label:labels[i]};
  });
  check(program.successors.length&&program.inputs.length===program.successors.length+1,'Incomplete transition');
  check(config.heads%config.groups===0,'Inconsistent head grouping');
  const requirements=family.requirements();
  const eligible=(providers,verify)=>family.eligible(providers,verify);
  // Trial results are kept in this binding's closure. A predecessor from
  // another model, layer, numerical configuration or sequence cannot enter.
  function probe(dot,observe){
    const states=new WeakMap();
    function run(x,previous){
      const last=previous===undefined?null:states.get(previous);
      check(previous===undefined||last,'Unbound predecessor');
      const position=last?last.position+1:0;
      const visible=config.window?Math.min(position+1,config.window):position+1;
      const env={...config,visible};
      const size=i=>{const n=env[names[i]];check(positive(n),'Unbound axis');return n;};
      check(x instanceof Float32Array&&x.length===product(program.inputs[0].axes.map(size))&&
        x.every(Number.isFinite),'Invalid activation');
      const args=program.inputs.map((a,i)=>{
        if(!i)return x.slice();
        if(last)return last.next.get(i);
        const init=config.initial[i];
        return init===null?null:new Float32Array(init);
      });
      const values=[],scales=new Map();
      const resolve=ref=>{
        if(ref.step!==undefined)return values[ref.step];
        if(ref.input!==undefined)return args[ref.input];
        const w=resources.get(ref.port);
        if(!scales.has(ref.port))scales.set(ref.port,parameter(w));
        return scales.get(ref.port);
      };
      for(const {op,primitive,attrs,sources,dependencies,selection,state,label} of executable){
        const shape=op.axes.map(size),length=product(shape);
        const indices=['add','mul','sum','reduceWeighted'].includes(primitive)?
          sources.map(from=>strides(from,[...op.axes,...op.reduction],size)):null;
        const inputs=dependencies.map((r,j)=>primitive==='dot'&&j===0?resources.get(r.port):resolve(r));
        const result=primitives[primitive]({dot,inputs,indices,attrs,config:env,op,size,shape,length,position,
          selection:selection&&resolve(selection),prior:state.length?resolve(state[0]):undefined});
        if(ArrayBuffer.isView(result)){
          check((op.kind==='state'||result.length===length)&&result.every(Number.isFinite),'Invalid result '+label);
          observe?.(label,result.slice());
        }
        values.push(result);
      }
      const next=new Map(program.successors.map(({input,step})=>[input,values[step]]));
      const outputs=[];
      for(const [i,item] of next)if(item?.key){
        observe?.('state.key',item.key.slice());observe?.('state.value',item.value.slice());
        outputs.push([i,hash(item.key),hash(item.value)]);
      }else outputs.push([i,hash(item)]);
      const output=values.at(-1);
      const key=identity({binding,position,predecessor:previous?.key??null,activation:hash(x),outputs,result:hash(output)});
      const successor=Object.freeze({key,position});
      states.set(successor,{position,next});
      return {output:output.slice(),successor};
    }
    return run;
  }
  // The verifier is external to the candidate. Scope its receipts to this
  // exact binding and the executable bytes before instantiating any code.
  function session(candidate,verify,observe){
    const module=candidate.module.slice();
    const provider=identity({binding,arithmetic,wasm:kappa(module)});
    check(candidate.provider===provider&&eligible([candidate],verify).length===1,
      'Unverified transition provider');
    return probe(contractRows(new WebAssembly.Instance(new WebAssembly.Module(module)).exports),observe);
  }
  return Object.freeze({binding,requirements,eligible,probe,session});
}
