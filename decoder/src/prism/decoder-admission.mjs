// Physical implementation, numerical obligations and authorized operand
// bindings are independent coordinates. A caller must supply evidence for
// their intersection. A comparison never grants permission to serve.
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {identity,missing,capabilityGuest,cheaper} from './intent.mjs';
import {timeline} from './schedule.mjs';
import sources from '../../prism/decoder-runtime.json' with {type:'json'};
import {rowImplementation} from './rows.mjs';
import {arithmetic} from './decoders.mjs';
import {encodedArithmetic} from './contractions.mjs';

export const runtime=identity(sources);
const check=ok=>{if(!ok)throw Error('Unverified transition provider');};
const canonical=items=>Object.freeze([...new Set(items)].sort());
const label=id=>isLabel(6,id);
const valid=n=>Number.isSafeInteger(n)&&n>0;
const live=signal=>signal instanceof AbortSignal&&!signal.aborted;

// Only the compatibility boundary of a single bound session uses a
// binding-qualified provider address. A shared offer must independently
// cover every binding, even when its entire arithmetic is already known.
export function obligations(plans,scope){
  const domains=canonical(plans.flatMap(p=>p.domains));
  if(!domains.every(d=>d===arithmetic||d===encodedArithmetic))throw Error('Incompatible contraction profile');
  const profile=domains.length>1?domains:domains[0]??arithmetic;
  const laws=plans.find(p=>p.laws)?.laws;
  if(plans.some(p=>p.laws&&p.laws!==laws))throw Error('Conflicting activation contracts');
  const bindings=canonical(plans.map(p=>p.binding));
  const required=new Map();
  const count=plans.reduce((n,p)=>n+p.occurrences,0);
  for(const p of plans)for(const r of p.requirements)required.set(r.key,r);
  const distinct=required.size;
  if(scope===undefined)for(const subject of bindings){
    const relation='binding',key=identity({relation,subject});
    required.set(key,Object.freeze({relation,subject,key}));
  }
  const keys=canonical(required.keys());
  const requirements=Object.freeze(keys.map(k=>required.get(k)));
  const subject=identity({capabilities:capabilityGuest.modelKappa,bindings,requirements:keys});
  const scratch=plans.reduce((n,p)=>Math.max(n,p.scratch),0);
  function describe(module,activation){
    check(module instanceof Uint8Array&&module.byteLength>0);
    check(laws?activation instanceof Uint8Array&&activation.byteLength>0:activation===undefined);
    return identity({...(scope===undefined?{}:{binding:scope}),arithmetic:profile,
      runtime,wasm:kappa(module),rowImplementation,...(laws?{activation:kappa(activation)}:{})});
  }
  function validate(candidate,verify,signal){
    check(live(signal)&&typeof verify==='function');
    const {provider,capacity,module:bytes,activation:ops,evidence}=candidate;
    if(laws?!(ops instanceof Uint8Array&&ops.byteLength):ops!==undefined)throw Error('Invalid activation contract');
    check(valid(capacity)&&bytes instanceof Uint8Array&&Array.isArray(evidence));
    // The bytes witnessed here are the bytes instantiated after approval.
    const module=new Uint8Array(bytes),activation=laws?new Uint8Array(ops):undefined;
    if(describe(module,activation)!==provider)return;
    const offered=new Map();
    for(const {requirement,receipt} of evidence){
      if(!required.has(requirement))continue;
      if(!label(receipt)||offered.has(requirement))return;
      offered.set(requirement,receipt);
    }
    const grants=[];
    for(const r of requirements){
      const receipt=offered.get(r.key);
      if(receipt&&verify(provider,r,receipt)===true)grants.push(r.key);
      check(live(signal));
    }
    if(missing(keys,[...offered.keys()],grants).length)return;
    const authority=identity({subject,provider,grants:keys.map(k=>[k,offered.get(k)])});
    return {provider,capacity,module,activation,authority};
  }
  function admit(candidate,verify,signal){
    const result=validate(candidate,verify,signal);
    check(result);
    return result;
  }
  // The authority prices complete realizations including preparation and
  // verification. There is no default quote or retry of a failed winner.
  function select(candidates,verify,price,signal){
    check(live(signal)&&typeof price==='function');
    let best;
    for(const candidate of candidates){
      const approved=validate(candidate,verify,signal);
      if(!approved)continue;
      const {capacity,provider,authority}=approved;
      const schedule=price(Object.freeze({subject,provider,authority,capacity}));
      check(live(signal));
      if(!schedule?.tasks?.length)continue;
      const costs=timeline({steps:[]},schedule);
      const {micros,peakBytes:bytes}=costs;
      if(bytes<=capacity&&cheaper(best,micros,bytes))best={micros,bytes,approved,costs};
    }
    if(!best)throw Error('No admissible execution schedule');
    check(live(signal));
    return {...best.approved,costs:best.costs};
  }
  return Object.freeze({bindings,subject,profile,laws,scratch,count,distinct,requirements,describe,admit,select});
}
