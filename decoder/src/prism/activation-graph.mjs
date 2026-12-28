// A law belongs to the value graph. Physical spans, compiler versions and
// binary receipts belong to the executable grant. Only affected operations
// and their descendants change identity when a law changes.
import {attentionPlan} from './representation.mjs';
import {normalized} from './ordered-attention.mjs';
import {residentState} from './recurrent-state.mjs';
import model from '../../prism/harness-model.json' with {type:'json'};
import {identity} from './intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

const square=['mul32','x','x'],width=['cast64','extent'];
const root=x=>['div32',1,['sqrt32',x]];
const rms=['mul32','x',root(['add32',['cast32',['div64',['sum64',square],width]],'epsilon'])];
const exp=x=>['Verdant.NaturalExponential.evaluate/f32',
  model.facets.desiredState.execution.rowProgram.exponential,x];
const sigmoid=['div32',1,['add32',1,exp(['neg','x'])]];
const decayed=['mul32','predecessor',exp('logDecay')];
const prediction=['roundExactDot32',decayed,'key'];
const correction=['mul32',['sub32','value',prediction],'gain'];
const delta=['add32',decayed,['mul32','key',correction]];
const readout=['mul32',['roundExactDot32','successor','query'],root(['cast32','extent'])];
export const recurrence=Object.freeze({delta,readout});
const addresses=Object.entries({rms,sigmoid,delta,readout,
  poolKeys:['ordered pool and rotation',rms],signedRootGate:['scaled signed root',sigmoid]})
  .map(([name,law])=>[name,identity({law,order:'ascending indices',rounding:'nearest ties even'})]);
export const activationLaws=Object.freeze(Object.fromEntries(addresses));

// These operations have their own rounded definitions. In particular,
// dividing by the denominator is not multiplication by a rounded reciprocal.
const program=(name,...args)=>identity({operation:name,args,domain:'binary32'});
export const nonlinearLaws=Object.freeze({...activationLaws,
  silu:program('vTensor.VectorSiLU','x','row width','Verdant scalar suffix'),
  swiglu:program('vTensor.VectorSwiGLU','x','gate','row width','Verdant scalar suffix'),
  softplus:program('Verdant.Softplus','x'),
  spectrum:program('Verdant.RotarySpectrum','plain NEOX','advance32','mul32','add32'),
  appendHalf:program('append','binary16.nearestEven','absolute position','key','value'),
  onlineMean:program('Verdant.OnlineWeightedMean','ascending visibility',
    ['cast32',['sum64',['mul32','query','widened key']]],'binary32 scale',exp('pivot difference'),'widened value'),
  wideSum:program('cast32',['sum64','row']),
  renormalize:program('div32','selected',['max','binary16.minimumNormal',['cast32',['sum64','selected']]]),
  softmax:program('Verdant.NormalizedExponential',exp('centered'),'sum64','reciprocal64','cast32','mul32'),
  l2:program('mul32',['rms',activationLaws.rms,['div32','epsilon','extent']],root('extent'))
});
export const knownLaws=x=>x===activationLaws||x===nonlinearLaws;
const admitted=new WeakSet();
export const isActivationGraph=instance=>admitted.has(instance);
const check=ok=>{if(!ok)throw Error('Invalid activation realization');};
const positive=n=>Number.isSafeInteger(n)&&n>0;
const word=Float32Array.BYTES_PER_ELEMENT;
const page=2**16; // WebAssembly page size
export function activationGraph(bytes,capacity,laws=activationLaws){
  check(knownLaws(laws));
  check(bytes instanceof Uint8Array&&positive(capacity));
  const source=new Uint8Array(bytes),module=new WebAssembly.Module(source);
  check(!WebAssembly.Module.imports(module).length);
  const api=new WebAssembly.Instance(module).exports;
  const start=api.__heap_base.value>>>0;
  check(['rms','hyper','sigmoid','delta'].every(k=>typeof api[k]==='function')&&
    start%word===0&&api.memory.buffer.byteLength<=capacity);
  const extra=['spectrum','silu','swiglu','softmax','softplus'];
  const expanded=laws===nonlinearLaws;
  check(extra.every(k=>expanded?typeof api[k]==='function':api[k]===undefined));
  check(expanded===(typeof api.pivot_weight==='function'));
  const stats={...(expanded?Object.fromEntries(extra.map(k=>[k,0])):{}),rms:0,hyper:0,sigmoid:0,delta:0,readBytes:0,writtenBytes:0};
  check(expanded===(typeof api.causal==='function'));
  const phases=expanded&&typeof api.phase==='function';
  if(phases)stats.phase=0;
  const state=expanded?residentState(api,start,capacity,stats):null;
  let scratch=0,loan;
  const available=()=>loan?.offset??scratch;
  function extent(words){
    const end=start+word*words;
    check(positive(words)&&Number.isSafeInteger(end)&&Math.ceil(end/page)*page<=capacity);
    check(!loan||words<=loan.offset);
    state?.reserve(words);
    scratch=Math.max(scratch,words);
    const extra=end-api.memory.buffer.byteLength;
    if(extra>0)api.memory.grow(Math.ceil(extra/page));
    return new Float32Array(api.memory.buffer,start,words);
  }
  function apply(kind,inputs,outputs,count,...parameters){
    const mem=extent(count);
    let offset=0;
    for(const x of inputs){
      mem.set(x,offset);
      offset+=x.length;
      stats.writtenBytes+=x.byteLength;
    }
    check(api[kind](...parameters));
    stats[kind]++;
    for(const [y,at] of outputs){
      check(at+y.length<=mem.length);
      y.set(mem.subarray(at,at+y.length));
      stats.readBytes+=y.byteLength;
    }
  }
  const graph=Object.freeze({
    implementation:kappa(source),capacity,laws,
    ...(phases?{
      phase(base,position,y){
        check(y instanceof Float32Array&&positive(y.length)&&y.length%2===0&&
          Number.isFinite(Math.fround(base))&&Math.fround(base)>0&&
          Number.isInteger(position)&&position>=0&&position<2**31);
        apply('phase',[],[[y,0]],y.length,y.length,base,position);
        return y;
      }
    }:{}),
    ...(expanded?{
      spectrum(x,width,dims,base,position,y=new Float32Array(x.length)){
        check(positive(width)&&x.length%width===0&&x.length===y.length&&
          positive(dims)&&dims<=width&&dims%2===0&&Number.isFinite(Math.fround(base))&&Math.fround(base)>0&&
          Number.isInteger(position)&&position>=0&&position<2**31);
        apply('spectrum',[x],[[y,0]],x.length,x.length,width,dims,base,position);
        return y;
      },
      pivotWeight(difference){
        check(Number.isFinite(difference)&&difference<=0);
        const value=api.pivot_weight(difference);
        check(Number.isFinite(value));
        return value;
      },
      silu(x,width,y=new Float32Array(x.length)){
        check(positive(width)&&x.length%width===0&&x.length===y.length);
        apply('silu',[x],[[y,0]],x.length,x.length,width);
        return y;
      },
      swiglu(x,b,width,y=new Float32Array(x.length)){
        check(positive(width)&&x.length%width===0&&x.length===b.length&&x.length===y.length);
        apply('swiglu',[x,b],[[y,0]],2*x.length,x.length,width);
        return y;
      },
      softplus(x,y=new Float32Array(x.length)){
        check(x.length===y.length);
        apply('softplus',[x],[[y,0]],x.length,x.length);
        return y;
      },
      // Only an internal, non-escaping output can borrow the suffix.
      // The compiler supplies the largest overlapping prefix demand.
      lend(keys,length,overlap){
        check(positive(length)&&length===keys.heads*keys.d);
        if(loan||overlap===Infinity)return;
        check(Number.isSafeInteger(overlap)&&overlap>=0);
        const offset=scratch-length;
        if(offset<overlap||offset<attentionPlan(keys,scratch).words)return;
        const data=new Float32Array(api.memory.buffer,start+offset*word,length);
        loan={data,offset};
        return {data,release(){check(loan?.data===data);loan=undefined;}};
      },
      attention(inputs,y,metrics){
        // Scratch ends strictly before the first recurrent extent. Never
        // let the borrowed view escape, even when memory grows later.
        const {words}=attentionPlan(inputs[1],available());
        const work=new Float32Array(api.memory.buffer,start,words);
        if(loan?.data===y)metrics.sharedOutputBytes+=y.byteLength;
        return normalized(inputs,y,work,(n,width)=>{
          check(n<=words&&api.softmax(n,width));
          stats.softmax+=n/width;
          stats.writtenBytes+=n*word;
          stats.readBytes+=n*word;
        },graph.pivotWeight,metrics);
      },
      softmax(x,width,y=new Float32Array(x.length)){
        check(positive(width)&&x.length%width===0&&x.length===y.length);
        for(let i=0;i<x.length;i+=width)
          apply('softmax',[x.subarray(i,i+width)],[[y.subarray(i,i+width),0]],width,width,width);
        return y;
      }
    }:{}),
    reserve(words){
      extent(words);
      return api.memory.buffer.byteLength;
    },
    stats:()=>({...stats,...state?.stats(),resident:api.memory.buffer.byteLength}),
    normalize(x,width,eps,y){
      check(positive(width)&&x.length%width===0&&Number.isFinite(eps)&&eps>0&&x.length===y.length);
      apply('rms',[x],[[y,0]],x.length,x.length,width,eps);
      return y;
    },
    sigmoid(x,y=new Float32Array(x.length)){
      check(x.length===y.length);
      apply('sigmoid',[x],[[y,0]],x.length,x.length);
      return y;
    },
    hyper(x,gate,scale,y){
      check(x.length===gate.length&&x.length%y.length===0&&Number.isFinite(scale));
      const n=x.length;
      apply('hyper',[x,gate],[[y,2*n]],2*n+y.length,n,y.length,scale);
      return y;
    },
    advance([key,value,g,b],prior,query,{d,heads,groups}){
      check([d,heads,groups].every(positive)&&heads%groups===0&&prior.length===heads*d*d&&
        value.length===heads*d&&key.length===groups*d&&query.length===key.length&&
        g.length===heads&&b.length===heads);
      const state=new Float32Array(prior.length),output=new Float32Array(value.length);
      for(let h=0;h<heads;h++){
        const col=(h%groups)*d,base=h*d,row=base*d;
        apply('delta',[prior.subarray(row,row+d*d),key.subarray(col,col+d),
          value.subarray(base,base+d),query.subarray(col,col+d)],
          [[state.subarray(row,row+d*d),0],[output.subarray(base,base+d),d*d+3*d]],
          d*d+4*d,d,g[h],b[h]);
      }
      return {state,output};
    }
  });
  state?.bind(graph);
  admitted.add(graph);
  return graph;
}
