// The Console emits the transition relation and the integer kernel together.
// Bind this once at activation. Neither an address nor an execution receipt
// supplied by a caller confers authority to publish a successor.
import {trace} from '@opentelemetry/api';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import evidence from '../../prism/computation.json' with {type:'json'};
import {address} from './admission.mjs';
import {bindLifecycle} from './execution.mjs';
import {telemetry} from '../telemetry.mjs';

const {guest,states,events,uml,modelKappa}=bindLifecycle(evidence);
const {api,authorization}=evidence.prismModel.facets;
const semantics=address({operation:api.operation,operands:api.operands,encoding:api.encoding,
  result:api.result,lanes:api.lanes});
const width=Int32Array.BYTES_PER_ELEMENT;
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const word=x=>Number.isInteger(x)&&(x|0)===x;
const packed=bytes=>new DataView(bytes.buffer,bytes.byteOffset,width).getInt32(0,true);
function encode(value) {
  if (!word(value)) throw Error('Invalid integer witness');
  const bytes=new Uint8Array(width);
  new DataView(bytes.buffer).setInt32(0,value,true);
  return bytes;
}
function reference(x,y) {
  const a=new Int8Array(encode(x).buffer),b=new Int8Array(encode(y).buffer);
  return a.reduce((sum,v,i)=>sum+v*b[i],0);
}

export const tensorContract=Object.freeze({modelKappa,operation:api.operation,
  representation:authorization.representations[0],semantics});
if (api.lanes!==width || !authorization.operations.includes(api.operation))
  throw Error('Incompatible tensor contract');
export const localSurface=address({modelKappa,guest:evidence.wasm.blake3,execution:'local-wasm'});
export const consoleSurface=address({modelKappa,guest:evidence.wasm.blake3,
  execution:evidence.runs[0].runtime,transport:api.transport});
export function localDot(x,y) {
  if (!word(x)||!word(y)) throw Error('Invalid packed tensor');
  return guest.kappa_eval(x,y);
}

// A captured Console witness is eligible only for its actual input pair.
// It never authorizes a network request or a different operation.
export function consoleDot(x,y) {
  const run=evidence.runs.find(({executionResult:r})=>r.state===states.Running &&
    r.event===events.witness && r.x===x && r.y===y);
  if (!run || run.status!=='executed' || run.modelKappa!==modelKappa ||
      run.wasmBlake3!==evidence.wasm.blake3 || run.executionResult.nextState!==states.Witnessed)
    throw Error('No matching Console witness');
  return run.executionResult.kappaEval;
}

export function computationOf(operands,prior) {
  if (!isLabel(6,prior) || !Array.isArray(operands) || operands.length!==api.operands.length ||
      !operands.every(b=>b instanceof Uint8Array && b.length===width))
    throw Error('Invalid computation dependencies');
  const {operation,semantics}=tensorContract;
  const inputs=Object.freeze(operands.map(b=>kappa(b)));
  const key=address({operation,operands:inputs,prior,semantics});
  return Object.freeze({operation,operands:inputs,prior,semantics,key});
}

// A sequence owns its causal head. Identical roots can start independent
// branches. Only the synchronous verified settlement below mutates a head.
const heads=new WeakMap();
export function causalState(prior) {
  if (!isLabel(6,prior)) throw Error('Invalid causal root');
  const state=Object.freeze({get head(){return heads.get(state);}});
  heads.set(state,prior);
  return state;
}

// Quotes measure the complete path in a single clock domain. The authority
// supplies live capacity and the implementations, never an untrusted request.
// The lifetime of a verified result is a lease on a particular placement.
export function tensorProvider({surface,operation,representation,capacity,execute,alive,otel=telemetry()}) {
  if (!isLabel(6,surface)||!authorization.operations.includes(operation)||
      !authorization.representations.includes(representation)||
      ![capacity,execute,alive].every(f=>typeof f==='function')) throw Error('Unsupported tensor capability');
  if ((surface===localSurface && execute!==localDot)||(surface===consoleSurface && execute!==consoleDot))
    throw Error('Unbound kernel provenance');
  const provider=address({modelKappa,surface,operation,representation});
  const verified=new WeakMap();
  let active=false;
  return Object.freeze({provider,
    async resolve({operands,sequence,quotes,signal}) {
      const prior=heads.get(sequence);
      if (!prior || !Array.isArray(operands) || operands.length!==api.operands.length ||
          !operands.every(b=>b instanceof Uint8Array && b.length===width))
        throw Error('Invalid computation dependencies');
      const snapshot=Array.from(operands,b=>new Uint8Array(b));
      const computation=computationOf(snapshot,prior);
      const [x,y]=snapshot.map(packed);
      if (active) throw Error('Provider already running');
      const span=otel.begin('prism.computation');
      const log=trace.getSpan(span.context);
      active=true;
      let state=guest.uml_initial_state();
      const step=event=>{
        const next=guest.uml_step(state,events[event]);
        if(next<0) throw Error('Refused '+event+' from '+uml.states[state]);
        state=next;
        log.addEvent('prism.'+event,{'prism.state':uml.states[state]});
      };
      try {
        step('bind');
        log.setAttributes({'prism.provider.kappa':provider,'prism.computation.kappa':computation.key,
          'prism.program.kappa':modelKappa});
        step('plan');
        const grant=capacity();
        if (!natural(grant) || !Array.isArray(quotes)) throw Error('Invalid capacity or costs');
        let plan;
        for (const {micros,bytes,receipt} of quotes) {
          if (!natural(micros)||!natural(bytes)||bytes<width*(api.operands.length+1) || bytes>grant) continue;
          const saved=verified.get(receipt);
          if (receipt!==undefined && (!saved || receipt.computation!==computation.key ||
              alive(receipt.placement)!==true)) continue;
          if (!plan || micros<plan.micros || (micros===plan.micros && bytes<plan.bytes))
            plan={micros,bytes,saved};
        }
        if (!plan) throw Error('No admissible tensor plan');
        const {bytes,micros,saved}=plan;
        const source=saved?.receipt.kappa??null;
        const placement=address({computation:computation.key,provider,representation,grant,bytes,source});
        log.setAttributes({'prism.placement.kappa':placement,...(source?{'prism.source.kappa':source}:{}),'prism.execution.reused':!!saved,
          'prism.grant.bytes':grant,'prism.quote.us':micros});
        step('admit');
        signal?.throwIfAborted();
        const start=performance.now();
        const value=saved?saved.value:await execute(x,y,signal);
        const elapsed=Math.ceil((performance.now()-start)*1000);
        signal?.throwIfAborted();
        step('witness');
        const begin=performance.now();
        if (alive(placement)!==true || (saved && alive(saved.receipt.placement)!==true) ||
            !word(value) || (saved?value!==saved.value:value!==reference(x,y)))
          throw Error('Invalid computation witness or expired placement');
        const result=kappa(encode(value));
        const successor=address({prior,computation:computation.key,result});
        const costs=Object.freeze({elapsedMicros:elapsed,verificationMicros:Math.ceil((performance.now()-begin)*1000),
          reservedBytes:bytes,executions:saved?0:1,avoided:saved?1:0});
        const body={computation:computation.key,placement,provider,source,result,successor,costs,
          prior,operation,semantics,operands:computation.operands,representation,grant,surface,modelKappa};
        const receipt=Object.freeze({...body,kappa:address(body)});
        // No yield between checking the version and advancing it.
        signal?.throwIfAborted();
        if (heads.get(sequence)!==prior) throw Error('Stale computational predecessor');
        step('verify');
        step('settle');
        heads.set(sequence,successor);
        verified.set(receipt,{value,receipt});
        log.setAttributes({'prism.receipt.kappa':receipt.kappa,'prism.result.kappa':result,
          'prism.successor.kappa':successor,'prism.compute.avoided':costs.avoided,
          'prism.execution.us':elapsed,'prism.verification.us':costs.verificationMicros});
        span.end();
        return Object.freeze({value,receipt});
      } catch(error) {
        if (state===states.Planned) step('deny');
        if (state===states.Running) step('cancel');
        if (state===states.Witnessed) step('mismatch');
        if (state===states.Rejected) step('discard');
        span.end(signal?.aborted?'cancelled':'error');
        throw error;
      } finally {
        active=false;
      }
    }
  });
}
