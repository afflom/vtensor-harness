// Provider-independent numerical settlement. Only the admitted implementation
// knows operand layouts and the independent verification rule.
import {trace} from '@opentelemetry/api';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {identity as address,computation,cheaper} from './intent.mjs';
const natural=n=>Number.isSafeInteger(n)&&n>=0;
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
export function numericalProvider({lifecycle,operation,semantics,surface,representation,
  capacity,execute,alive,otel,validate,encode,verify,requiredBytes}) {
  const {guest,states,events,uml,modelKappa}=lifecycle;
  if (!isLabel(6,surface)||!isLabel(6,semantics)||!operation||!representation||
      ![capacity,execute,alive,validate,encode,verify,requiredBytes,otel?.begin].every(f=>typeof f==='function'))
    throw Error('Unsupported tensor capability');
  const provider=address({modelKappa,surface,operation,semantics,representation});
  const verified=new WeakMap();
  let active=false;
  return Object.freeze({provider,
    async resolve({operands,sequence,quotes,signal}) {
      const prior=heads.get(sequence);
      if (!prior || !Array.isArray(operands) || !operands.every(b=>b instanceof Uint8Array))
        throw Error('Invalid computation dependencies');
      const snapshot=operands.map(b=>new Uint8Array(b));
      if(validate(snapshot)!==true)throw Error('Invalid computation dependencies');
      const demand=requiredBytes(snapshot);
      if(!natural(demand)||demand<snapshot.reduce((n,b)=>n+b.byteLength,0))throw Error('Invalid resource demand');
      const intent=computation(operation,semantics,snapshot.map(b=>kappa(b)),prior);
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
        log.setAttributes({'prism.provider.kappa':provider,'prism.computation.kappa':intent.key,
          'prism.program.kappa':modelKappa});
        step('plan');
        const grant=capacity();
        if (!natural(grant) || !Array.isArray(quotes)) throw Error('Invalid capacity or costs');
        let plan;
        for (const {micros,bytes,receipt} of quotes) {
          if (!natural(micros)||!natural(bytes)||bytes<demand || bytes>grant) continue;
          const saved=verified.get(receipt);
          if (receipt!==undefined && (!saved || receipt.computation!==intent.key ||
              alive(receipt.placement)!==true)) continue;
          if (cheaper(plan,micros,bytes))
            plan={micros,bytes,saved};
        }
        if (!plan) throw Error('No admissible tensor plan');
        const {bytes,micros,saved}=plan;
        const source=saved?.receipt.kappa??null;
        const placement=address({computation:intent.key,provider,representation,grant,bytes,source});
        log.setAttributes({'prism.placement.kappa':placement,...(source?{'prism.source.kappa':source}:{}),'prism.execution.reused':!!saved,
          'prism.grant.bytes':grant,'prism.quote.us':micros});
        step('admit');
        signal?.throwIfAborted();
        const start=performance.now();
        const value=saved?structuredClone(saved.value):await execute(snapshot.map(b=>b.slice()),signal);
        const elapsed=Math.ceil((performance.now()-start)*1000);
        signal?.throwIfAborted();
        step('witness');
        const begin=performance.now();
        if (alive(placement)!==true || (saved && alive(saved.receipt.placement)!==true) ||
            (saved?kappa(encode(value))!==saved.receipt.result:verify(snapshot,value)!==true))
          throw Error('Invalid computation witness or expired placement');
        const encoded=encode(value);
        if(!(encoded instanceof Uint8Array) || encoded.byteLength+snapshot.reduce((n,b)=>n+b.byteLength,0)>bytes)
          throw Error('Unadmitted computational result');
        const result=kappa(encoded);
        const successor=address({prior,computation:intent.key,result});
        const costs=Object.freeze({elapsedMicros:elapsed,verificationMicros:Math.ceil((performance.now()-begin)*1000),
          reservedBytes:bytes,executions:saved?0:1,avoided:saved?1:0});
        const body={computation:intent.key,placement,provider,source,result,successor,costs,
          prior,operation,semantics,operands:intent.operands,representation,grant,surface,modelKappa};
        const receipt=Object.freeze({...body,kappa:address(body)});
        // No yield between checking the version and advancing it.
        signal?.throwIfAborted();
        if (heads.get(sequence)!==prior) throw Error('Stale computational predecessor');
        const retained=saved?saved.value:structuredClone(value);
        step('verify');
        step('settle');
        heads.set(sequence,successor);
        verified.set(receipt,{value:retained,receipt});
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
