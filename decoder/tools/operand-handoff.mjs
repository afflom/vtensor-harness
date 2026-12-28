// Prefix, replacement and cold control share an authenticated source.
// The only capability carried from the first cursor is its sealed root.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {inference} from '../src/prism/inference.mjs';
import {returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {readHeader} from '../src/prism/gguf.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {selectRealization} from '../src/prism/continuation.mjs';
import {operands} from '../src/prism/operand-proofs.mjs';
import {directory} from './checkpoint-directory.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk} from './import-trunk.mjs';
import oracle from '../prism/grouped-prompt.json' with {type:'json'};
import profile from '../prism/coverage-profile.json' with {type:'json'};
import dictionary from '../prism/lexicon.json' with {type:'json'};

const now=()=>performance.now(),elapsed=t=>Math.ceil((now()-t)*1000);
const run=now();
assert.equal(identity(await decoderRuntime('.')),runtime);
assert.equal(kappa(readFileSync('src/prism/gguf.mjs')),dictionary.reader);
const sdk=createTelemetry();
const {prompt,selected:{events:[first,next]}}=oracle;
const scope=identity({binding:profile.binding,comparison:identity(oracle)});
const files=await openTrunk(readHeader,process.availableMemory());
const root=mkdtempSync(join(tmpdir(),'prism-handoff-'));
const capacity=process.availableMemory();
const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
const {binding}=graph;
assert.equal(binding,profile.binding);
assert.equal(identity(graph.requirements),profile.requirements);
const activation=readFileSync('dist/planes.wasm');
const preparation={micros:elapsed(run),transport:files.stats().transportBytes};
const leases=[],events=[];
let pin;
function owner(){
  const keeper=new AbortController(),approved=new Map();
  const family=inference([graph],[files],{scope,capacity,signal:keeper.signal,authorize:permit=>{
    const claim=approved.get(permit.provider);
    assert.ok(claim&&!claim.signal.aborted);
    assert.equal(permit.subject,family.subject);
    assert.equal(permit.program,claim.program);
    assert.equal(permit.evidence,claim.evidence);
    assert.equal(permit.representation,identity(operands.views[permit.representation]));
    assert.equal(permit.scope,scope);
    const proof=operands.images[permit.program];
    assert.equal(permit.prepared,proof.prepared);
    if(proof.prepared)assert.equal(identity(operands.layouts[permit.prepared]),permit.prepared);
    assert.ok(!permit.verified);
    leases.push(permit);
    return true;
  }});
  return {family,approved,close(){
    keeper.abort();
    const stats=family.residence();
    assert.equal(stats.live+stats.resident,0);
    assert.ok(!stats.attached);
    return stats;
  }};
}
function session({family,approved},name,trial){
  const start=now(),before=family.residence();
  const life=new AbortController(),signal=life.signal;
  const module=readFileSync('dist/'+name+'-graph.wasm'),program=kappa(module);
  const proof=operands.images[program],provider=family.describe(module,activation);
  const candidate={module,activation,capacity};
  assert.ok(proof);
  approved.set(provider,{program,evidence:proof.evidence,signal});
  function issue(r){
    assert.equal(r.scope,'comparison');
    assert.equal(r.binding,binding);
    assert.equal(r.requirements,profile.requirements);
    assert.equal(r.provider,provider);
    return {...r,signal,receipt:proof.evidence};
  }
  const host=family.calibrate(candidate,issue,signal);
  let digest;
  const cursor=host.start(graph,returnedObservations(['output'],(_,x)=>{
    assert.equal(digest,undefined);digest=x;
  }),signal);
  const admitted=family.residence();
  const admission=elapsed(start);
  assert.ok(admitted.attached&&admitted.occupied);
  const store=directory(root,{signal,scope,capacity,authorize:r=>
    !r.verified&&r.binding===binding&&r.scope===scope&&(!pin?
      r.action==='retain'&&r.subject===first.successor:
      r.subject===pin.address&&['restore','consume'].includes(r.action))});
  const calls=[];
  function measure(kind,action,expected){
    digest=undefined;
    const prior=cursor.stats(),input=files.stats(),t=now(),result=action(),micros=elapsed(t);
    const end=cursor.stats(),after=files.stats();
    const e={kind,micros,resident:end.mapping.resident,live:end.poolLiveBytes,limit:end.poolCapacityBytes,
      peak:end.poolPeakBytes,linear:end.linearBytes};
    for(const key of ['products','elidedProducts','reads','bytes','avoidedBytes','reused','stagedBytes','directBytes','hits','installMicros'])
      e[key]=end[key]-prior[key];
    for(const key of ['transportBytes','authenticationBytes','ioMicros','verificationMicros'])
      e[key]=after[key]-input[key];
    if(end.rank){
      for(const key of ['direct','published','reads','inheritedReads','inheritedBytes','probes',
        'reprobes','delayed','verificationMicros','opportunityMicros','startupMicros','observedMicros',
        'growthMicros','growthDeclined','marginDeclined','expansions','placementMicros','readMicros','publishMicros','directMicros','calibrationMicros'])
        e['rank_'+key]=end.rank[key]-prior.rank[key];
      e.rank_live=end.rank.liveBytes;
    }
    assert.ok(e.live<=e.limit&&e.limit+admitted.privateBytes<=capacity);
    assert.equal(e.bytes+e.authenticationBytes,e.transportBytes);
    assert.equal(e.hits+e.stagedBytes,0);
    if(expected){
      e.successor=result.successor.key;e.position=result.successor.position;e.token=result.output[0];
      for(const k of ['successor','position','token'])assert.equal(e[k],expected[k]);
      if(kind==='restore'){
        assert.equal(digest,undefined);
        assert.equal(e.products+e.transportBytes+e.reads,0);
        assert.equal(result.equivalent,pin.equivalent);
        e.stateBytes=result.costs.readBytes;
      }else{
        e.scores=kappa(new Uint8Array(digest.buffer,digest.byteOffset,digest.byteLength));
        e.words=digest.length;
        for(const k of ['scores','words'])assert.equal(e[k],expected[k]);
        assert.equal(e.products+e.elidedProducts,expected.products);
      }
    }else e.stateBytes=result.costs.writtenBytes;
    calls.push(e);
    console.error(trial,kind,e.micros,e.products,e.transportBytes);
    return result;
  }
  try{
    if(!pin){
      measure('prompt',()=>cursor.prefill(prompt.map(id=>Uint32Array.of(id))),first);
      const {address,equivalent}=measure('retain',()=>cursor.retain(store));
      pin={address,equivalent};
    }else{
      const recovered=measure('restore',()=>cursor.restore(pin.address,store),first);
      measure('continuation',()=>cursor.advance(recovered.output),next);
    }
  }finally{
    const t=now();
    life.abort();
    host.close();
    approved.delete(provider);
    assert.ok(cursor.signal.aborted&&host.signal.aborted);
    const release=elapsed(t),held=family.residence();
    assert.ok(!held.attached&&!held.occupied);
    assert.equal(host.stats().clients+host.stats().ops.stateBytes,0);
    const record={trial,provider,program,authority:host.authority,admission,
      link:held.linkedMicros-before.linkedMicros,release,total:elapsed(start),before,admitted,held,calls};
    events.push(record);
    for(const call of calls){
      const op=sdk.begin('prism.operands.'+call.kind);
      trace.getSpan(op.context).setAttributes(Object.fromEntries(Object.entries({
        trial,provider,program,admission,link:record.link,release,...call
      }).map(([k,v])=>['prism.operands.'+k,v])));
      op.end();
    }
  }
}

const order=process.argv.slice(2);
if(!order.length)order.push('compiled','grouped');
assert.equal(order.length,2);
assert.ok(order.every(n=>['compiled','grouped','oriented','ranked','ranked-grouped'].includes(n))&&order[0]!==order[1]);
const resident=owner();
try{
  session(resident,order[0],'writer');
  session(resident,order[1],'retained');
  const retired=resident.close();
  const empty=owner();
  try{session(empty,order[1],'cold');}finally{empty.close();}
  const [writer,replacement,cold]=events;
  if(leases[0].prepared){
    assert.equal(leases[0].prepared,leases[1].prepared);
    assert.equal(replacement.calls[0].rank_live,writer.calls[1].rank_live);
    assert.equal(cold.calls[1].rank_inheritedReads,0);
  }
  assert.notEqual(writer.program,replacement.program);
  assert.notEqual(writer.authority,replacement.authority);
  assert.equal(replacement.before.resident,writer.held.resident);
  assert.equal(replacement.calls[0].resident,writer.held.resident);
  assert.equal(cold.before.resident,0);
  const offers=[replacement,cold].map(event=>{
    const {trial,total,calls}=event;
    const bytes=Math.max(...calls.map(e=>e.peak+capacity-e.limit));
    const schedule={resources:{owner:0},tasks:[{id:trial,kind:'handoff',micros:total,
      transportBytes:calls.reduce((n,e)=>n+e.transportBytes+(e.stateBytes??0),0),
      requires:[],lanes:['owner']}],reservations:[{from:trial,through:trial,bytes}]};
    return {subject:next.successor,capacity,trial,schedule,enabled:()=>true};
  });
  const {offer,costs}=selectRealization(next.successor,offers);
  const {spans}=await sdk.snapshot();
  const attributes=spans.filter(s=>s.name.startsWith('prism.operands.')).map(s=>s.attributes);
  assert.equal(attributes.length,events.flatMap(r=>r.calls).length);
  console.log(JSON.stringify({binding,runtime,scope,capacity,preparation,prompt,pin,leases,events,
    retired,attributes,decision:{trial:offer.trial,costs}},null,2));
}finally{resident.close();files.close();await sdk.shutdown();}
