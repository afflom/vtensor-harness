import {bindTransition,contractRows} from '../src/prism/transition.mjs';
import {qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {extentFile} from '../src/prism/extent-file.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa,toHex} from '../node_modules/prism-code/src/blake3.mjs';
import spec from '../prism/decoder-operands.json' with {type:'json'};
import comparison from '../prism/decoder-comparison.json' with {type:'json'};
const check=ok=>{if(!ok)throw Error('Layer continuation disagreement');};
export async function evaluate({position,pin,capacity},{origin,load,open}){
  const {steps,binding}=comparison.qwen;
  const step=steps[position];
  const module=await load('decoder');
  check(kappa(module)===comparison.wasm);
  const wasm=(await WebAssembly.instantiate(module)).instance.exports;
  const desc=qwenRecurrentDecoder(),{weights,config}=spec.qwen;
  const operands=new Map(),data=new Map();
  let fetched=0;
  for(const item of weights)operands.set(item.role,{...item,read(offset,n){
    check(data.has(item.role)&&offset>=0&&offset+n<=item.bytes);
    return data.get(item.role).subarray(offset,offset+n);
  }});
  const graph=bindTransition(desc,config,operands);
  check(graph.binding===binding);
  const scope=identity({binding,origin});
  const grant=extentFile(await open(scope,!pin),{capacity,scope,signal:new AbortController().signal,
    authorize:r=>r.binding===binding&&r.scope===scope&&(r.action==='retain'?r.subject===step.successor:r.subject===pin)});
  const observed=new Set();
  let run;
  try{
    run=graph.probe(contractRows(wasm,capacity),(label,v)=>{
      check(kappa(new Uint8Array(v.buffer,v.byteOffset,v.byteLength))===step.activations[label].kappa);
      observed.add(label);
    });
    const previous=pin?run.restore(pin,grant.lease):null;
    check((previous?.successor.key??null)===step.predecessor);
    const {products,reads}=run.stats();
    check(!products&&!reads);
    for(const [name,item] of operands){
      const bytes=await load('weight/'+name);
      check(bytes.length===item.bytes&&toHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))===item.sha256);
      data.set(name,bytes);
      fetched+=bytes.length;
    }
    const x=await load('input/'+position);
    check(kappa(x)===step.input);
    const result=run(new Float32Array(x.buffer),previous?.successor);
    check(observed.size===Object.keys(step.activations).length&&result.successor.key===step.successor);
    check(kappa(new Uint8Array(result.output.buffer))===step.output);
    const saved=run.retain(result.successor,grant.lease);
    return {position,products,reads,restored:previous?.payload??0,fetched,observations:observed.size,
      output:step.output,successor:step.successor,address:saved.address,written:saved.costs.writtenBytes};
  }finally{run?.close();grant.close();}
}
