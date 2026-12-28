// Graph incidence is a structural property. Compile it before admitting a
// physical realization. Authority grants belong to bindings, never names.
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {identity} from './intent.mjs';
import {selectRealization} from './continuation.mjs';

const check=ok=>{if(!ok)throw Error('Invalid realization coverage');};
const label=value=>isLabel(6,value);
const freeze=Object.freeze;

export function coverage(graphs,family){
  const {subject,requirements,bindings}=family;
  const consumers=new Map(requirements.map(r=>[r.key,new Set()]));
  const definitions=new Map();
  for(const graph of graphs){
    const {binding}=graph,definition=identity(graph.requirements);
    if(definitions.has(binding)){
      check(definitions.get(binding)===definition);
      continue;
    }
    definitions.set(binding,definition);
    for(const r of graph.requirements){
      check(consumers.has(r.key));
      consumers.get(r.key).add(binding);
    }
    const key=identity({relation:'binding',subject:binding});
    check(consumers.has(key));
    consumers.get(key).add(binding);
  }
  check(definitions.size===bindings.length);
  const demands=freeze(bindings.map(binding=>freeze({binding,requirements:definitions.get(binding)})));
  const incidence=freeze(requirements.map(({key})=>{
    const sources=freeze([...consumers.get(key)].sort());
    check(sources.length>0);
    return freeze({requirement:key,bindings:sources});
  }));
  const definition=identity({subject,demands,incidence});

  // A grant is supplied independently of the offer. It names the complete
  // requirement set that the issuer checked for this particular binding.
  function witness(candidate,scope,issue,signal){
    signal.throwIfAborted();
    const {module,activation,capacity}=candidate;
    check(Number.isSafeInteger(capacity)&&capacity>0);
    const provider=family.describe(module,activation);
    const leases=[],receipts=new Map();
    for(const {binding,requirements} of demands){
      const request=freeze({scope,provider,binding,requirements});
      const grant=issue(request);
      signal.throwIfAborted();
      if(!grant)return;
      const {receipt,signal:lease}=grant;
      if(!Object.keys(request).every(k=>request[k]===grant[k])||!label(receipt)||
         !(lease instanceof AbortSignal)||lease.aborted)return;
      leases.push(lease);
      receipts.set(binding,receipt);
    }
    const active=AbortSignal.any([signal,...leases]);
    if(active.aborted)return;
    const evidence=incidence.map(({requirement,bindings})=>{
      const grants=bindings.map(b=>[b,receipts.get(b)]);
      return freeze({requirement,receipt:identity({scope,provider,requirement,grants})});
    });
    const claims=new Map(evidence.map(e=>[e.requirement,e.receipt]));
    const authority=identity({subject,provider,grants:[...claims]});
    const descriptor=freeze({scope,definition,subject,provider,authority,capacity});
    const grants=freeze(demands.map(d=>freeze({...d,receipt:receipts.get(d.binding)})));
    const record=freeze({descriptor,grants,evidence:freeze(evidence)});
    const offer=freeze({module,activation,capacity,provider,evidence});
    // The decoder copies and re-addresses the selected bytes just before
    // use, even when another pricing callback has held the original view.
    const verify=(id,r,digest)=>!active.aborted&&provider===id&&claims.get(r.key)===digest;
    return {record,offer,verify,signal:active};
  }

  function choose({offers,scope,issue,price,signal}){
    check((scope==='comparison'||scope==='execution')&&typeof issue==='function'&&
      typeof price==='function'&&signal instanceof AbortSignal);
    const plans=[];
    for(const candidate of offers){
      const approved=witness(candidate,scope,issue,signal);
      if(!approved)continue;
      const {descriptor}=approved.record;
      const schedule=price(descriptor);
      signal.throwIfAborted();
      if(!schedule)continue;
      plans.push({subject,capacity:descriptor.capacity,schedule,approved,
        enabled:()=>!approved.signal.aborted});
    }
    // A later issuer or pricing decision may revoke an earlier grant.
    // Only live plans compete. A chosen realization is never retried.
    const {offer,costs}=selectRealization(subject,plans);
    offer.approved.signal.throwIfAborted();
    return {...offer.approved,costs};
  }
  function calibrate(offer,issue,signal){
    check(typeof issue==='function'&&signal instanceof AbortSignal);
    const entry=witness(offer,'comparison',issue,signal);
    check(entry);
    return entry;
  }
  return freeze({definition,demands,incidence,choose,calibrate});
}
