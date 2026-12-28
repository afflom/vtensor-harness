// Independent causal chains share the same physical providers and scope.
// This observer checks recorded answers. It never supplies them as inputs.
import {readFileSync,openSync,fstatSync,closeSync,readSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {inference} from '../src/prism/inference.mjs';
import {observations,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {importMuse} from './import-muse.mjs';
import headers from '../prism/muse/headers.json' with {type:'json'};
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {directory as store} from './checkpoint-directory.mjs';
import {openTrunk} from './import-trunk.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import spec from '../prism/decoder-operands.json' with {type:'json'};
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
import text from '../prism/semantic-trunk.json' with {type:'json'};

import specialized from '../prism/coverage-profile.json' with {type:'json'};
import packedLayers from '../prism/packing-layers.json' with {type:'json'};
import packedText from '../prism/packing-trunk.json' with {type:'json'};
import equationsLayers from '../prism/equations-layers.json' with {type:'json'};
import equationsText from '../prism/equations-trunk.json' with {type:'json'};
import planesLayers from '../prism/planes-layers.json' with {type:'json'};
import planesText from '../prism/planes-trunk.json' with {type:'json'};
import {comparePlanes} from './compare-planes.mjs';
const records=new Map([
  ['planes',{layers:planesLayers,text:planesText}],
  ['direct',{layers,text}],
  ['compiled',{layers:packedLayers,text:packedText}],
  ['equations',{layers:equationsLayers,text:equationsText}]
]);
// A comparison covers the intersection of projection and activation
// identities. Do not infer evidence for a Cartesian product of the two.
function guestInventory(paths){
  const files=new Map();
  for(const path of paths){
    const bytes=readFileSync('dist/'+path+'.wasm');
    files.set(kappa(bytes),bytes);
  }
  return files;
}
export const variants=Object.freeze([...records.keys()]);

export async function measureFamily(build,directory,names,prices,handoff){
let denseBytes=0;
assert.equal(identity(await decoderRuntime('.')),runtime);
const source=await openTrunk(build,process.availableMemory()),owned=new Map();
const telemetry=createTelemetry();
const digest=x=>kappa(new Uint8Array(x.buffer,x.byteOffset,x.byteLength));
const read=(fd,at,n,target=new Uint8Array(n))=>{
  for(let i=0;i<n;){
    const count=readSync(fd,target,i,n-i,at+i);
    assert.ok(count>0);
    i+=count;
  }
  return target;
};
const stamp=fd=>{const {dev,ino,size,ctimeNs,mtimeNs}=fstatSync(fd,{bigint:true});return {dev,ino,size,ctimeNs,mtimeNs};};
function check(){
  source.check();
  for(const [fd,before] of owned)assert.deepEqual(stamp(fd),before);
}
try{
  const {spec:model,report}=source;
  assert.deepEqual(report,profile);
  function view(name,w){
    assert.equal(w.address,identity({sha256:w.source,offset:w.offset,bytes:w.bytes}));
    const fd=openSync(join(directory,name,w.role),'r');
    owned.set(fd,stamp(fd));
    assert.equal(owned.get(fd).size,BigInt(w.bytes));
    const sha=createHash('sha256'),chunk=new Uint8Array(fstatSync(fd).blksize);
    for(let at=0;at<w.bytes;at+=chunk.length){
      const n=Math.min(w.bytes-at,chunk.length);
      sha.update(read(fd,at,n,chunk).subarray(0,n));
    }
    assert.equal(sha.digest('hex'),w.sha256);
    return {...w,read:(at,n,target)=>{
      assert.ok(at>=0&&n>0&&at+n<=w.bytes);
      denseBytes+=n;
      return read(fd,at,n,target);
    }};
  }
  const projections=guestInventory(['direct-graph','compiled-graph']);
  const activations=guestInventory(['nonlinear','equations','planes']);
  const declarations=[],clients=[];
  let host;
  function admit(id,graph,control,input){
    let observation,last;
    assert.equal(graph.binding,control.binding);
    const record=(label,x)=>{
      if(input||label==='output'){
        assert.ok(!Object.hasOwn(observation,label));
        observation[label]={kappa:digest(x),words:x.length};
      }
    };
    assert.equal(identity(graph.requirements),input?control.requirements:specialized.requirements);
    let run;
    declarations.push({graph,start(){
      run=host.start(graph,input?record:observations(['output'],record),source.signal);
    }});
    clients.push({id,steps:control.steps,invoke(record,i){
      observation={};
      // Text begins with the admitted prompt and then uses its own prediction.
      const x=input?input(i):Uint32Array.of(i<control.tokens.length?control.tokens[i]:last);
      if(input)assert.equal(digest(x),record.input);
      else assert.equal(x[0],record.input);
      const {successor,output}=run.advance(x);
      assert.equal(successor.key,record.successor);
      if(input){
        assert.deepEqual(observation,record.activations);
        assert.equal(digest(output),record.output);
      }else{
        assert.equal(observation.output.kappa,record.scores);
        assert.equal(output[0],record.token);
        last=output[0];
      }
      return {successor:successor.key,observed:identity(observation)};
    },transfer(root,scope,at,pin){
      const target=control.steps[at-1];
      const lease=store(root,{scope,capacity,signal:source.signal,
        authorize:r=>r.binding===graph.binding&&!r.verified&&(pin?
          r.subject===pin.address&&(r.action==='restore'||r.action==='consume'):
          r.subject===target.successor&&r.action==='retain')});
      if(!pin){
        const {address,equivalent,costs}=run.retain(lease);
        return {pin:{binding:graph.binding,key:target.successor,address,equivalent},costs};
      }
      assert.equal(pin.binding,graph.binding);
      assert.equal(pin.key,target.successor);
      const {successor,equivalent,output,costs}=run.restore(pin.address,lease);
      assert.equal(successor.key,pin.key);
      assert.equal(successor.position,at-1);
      assert.equal(equivalent,pin.equivalent);
      if(input)assert.equal(digest(output),target.output);
      else{
        assert.equal(output[0],target.token);
        last=output[0];
      }
      return {pin,costs};
    },release(){run.close();}});
  }
  function layer(name,sequence){
    const expected=spec[name].weights.map(w=>w.address).sort();
    const matches=sequence.instances.filter(i=>i.stage.binding===layers[name].binding);
    assert.equal(matches.length,1);
    const [{stage,width,addresses}]=matches;
    assert.deepEqual(addresses.toSorted(),expected);
    admit(name,stage,layers[name],step=>Float32Array.from({length:width},(_,i)=>Math.sin((step+1)*(i+1))));
  }
  layer('qwen',bindQwenText(model,source.read,undefined,nonlinearLaws));
  admit('text',bindQwenText(model,source.read,encodedArithmetic,nonlinearLaws).greedy,text);
  // The available dense fixture covers one layer. Scope its reader to
  // precisely those authenticated spans of the imported architecture.
  const views=new Map(spec.muse.weights.map(w=>[w.address,view('muse',w)]));
  layer('muse',importMuse(headers).bindText((w,at,n,target)=>{
    const verified=views.get(w.address);
    assert.ok(verified&&verified.bytes===w.bytes&&verified.format===w.format);
    return verified.read(at,n,target);
  },undefined,nonlinearLaws));
  // These independent comparison records cover the listed bindings and
  // trajectories only. They cannot authorize a deployment or a session.
  const family=inference(declarations.map(d=>d.graph),[{check,signal:source.signal}]);
  const plan=family.coverage;
  const demand=identity({subject:family.subject,steps:clients.map(({id,steps})=>
    [id,steps.map(({input,successor})=>[input,successor])])});
  const pinned=new Map();
  const capacity=process.availableMemory();
  const offers=names.map(name=>{
    const reference=records.get(name);
    const {layers:l,text:t}=reference;
    const module=projections.get(l.guest),activation=activations.get(l.activation);
    assert.ok(module&&activation);
    comparePlanes(l,layers);
    comparePlanes(t,text);
    assert.equal(kappa(module),l.guest);
    assert.equal(l.guest,t.wasm);
    assert.equal(kappa(activation),l.activation);
    assert.equal(l.activation,t.activation);
    assert.equal(t.binding,specialized.binding);
    assert.equal(specialized.reference,identity(text));
    assert.equal(specialized.profile,identity(profile));
    const provider=family.describe(module,activation);
    const grants=new Map();
    function register({binding,requirements},receipt){
      assert.ok(!grants.has(binding));
      grants.set(binding,{scope:'comparison',provider,binding,requirements,receipt,signal:source.signal});
    }
    register(l.qwen,identity(l));
    register(l.muse,identity(l));
    register({binding:t.binding,requirements:specialized.requirements},identity(t));
    assert.ok(!pinned.has(provider));
    pinned.set(provider,{grants,name,reference});
    return {module,activation,capacity};
  });
  const issue=({provider,binding})=>pinned.get(provider)?.grants.get(binding);
  const price=descriptor=>{
    const prior=prices.find(p=>p.admission.provider===descriptor.provider);
    assert.equal(prior.demand,demand);
    for(const k of ['subject','definition','authority','scope'])assert.equal(prior.admission[k],descriptor[k]);
    return prior.schedule;
  };
  const counts={};
  for(const {relation} of family.requirements)counts[relation]=(counts[relation]??0)+1;
  const begin=performance.now();
  const op=telemetry.begin('prism.provider.admit');
  try{
    if(prices)host=family.selectBound({offers,scope:'comparison',signal:source.signal,issue,price});
    else{
      assert.equal(offers.length,1);
      host=family.calibrate(offers[0],issue,source.signal);
    }
    for(const d of declarations)d.start();
    trace.getSpan(op.context).setAttributes({'prism.provider.kappa':host.provider,
      'prism.graph.kappa':family.subject,'prism.requirements.total':family.count,
      'prism.requirements.distinct':family.distinct,'prism.bindings':family.bindings.length,
      'prism.requirements.shared':plan.incidence.filter(r=>r.bindings.length>1).length,
      'prism.authority.kappa':host.authority,...(prices?{'prism.schedule.micros':host.costs.micros}:{})});
    op.end(); // Cost telemetry is emitted after the last consumer.
  }catch(error){op.end('error');throw error;}
  const {provider,coverage:{descriptor,grants,evidence}}=host;
  const {name,reference}=pinned.get(provider);
  const claims=new Map(evidence.map(e=>[e.requirement,e.receipt]));
  const obligations=family.requirements.map(({relation,subject,key})=>[relation,subject,claims.get(key)]);
  const admission={...descriptor,runtime,grants,obligations,
    occurrences:family.count,distinct:family.distinct,counts,verified:evidence.length,
    micros:Math.ceil((performance.now()-begin)*1000)};
  const steps=[];
  const volume=()=>source.stats().transportBytes+denseBytes;
  const boundary=text.tokens.length;
  const moves=[];
  function transfer(){
    const {root,pins,scope}=handoff;
    assert.equal(scope,identity({demand,boundary}));
    for(const client of clients){
      const pin=pins?.find(p=>p.client===client.id)?.pin;
      assert.equal(!!pin,!!pins);
      const operation=pins?'restore':'retain';
      const span=telemetry.begin('prism.frontier.'+operation);
      try{
        const prior=host.stats().rows,bytes=volume();
        const {pin:result,costs}=client.transfer(root,scope,boundary,pin);
        const after=host.stats().rows;
        const products=after.products-prior.products,reads=after.reads-prior.reads,transportBytes=volume()-bytes;
        assert.equal(products+reads+transportBytes,0);
        const record={client:client.id,operation,pin:result,costs,products,reads,transportBytes};
        moves.push(record);
        trace.getSpan(span.context).setAttributes({'prism.binding.kappa':result.binding,
          'prism.frontier.kappa':result.key,'prism.state.kappa':result.equivalent,
          'prism.frontier.products':products,'prism.frontier.read.bytes':costs.readBytes,
          'prism.frontier.write.bytes':costs.writtenBytes,'prism.frontier.micros':costs.elapsedMicros});
        span.end();
      }catch(error){span.end('error');throw error;}
    }
  }
  if(handoff?.pins)transfer();
  for(let i=handoff?.pins?boundary:0;clients.some(c=>i<c.steps.length);i++)for(const client of clients){
    if(handoff&&!handoff.pins&&i>=boundary)continue;
    if(i>=client.steps.length)continue;
    const before=host.stats().rows;
    const bytes=volume(),start=performance.now();
    const result=client.invoke(client.steps[i],i);
    const elapsedMs=performance.now()-start;
    const after=host.stats().rows;
    const delta=Object.fromEntries(['reads','bytes','avoidedBytes','products','activations','activationHits',
      'stagedBytes','directBytes','inputBytes','activationBytesAvoided','shapeIndependentHits'].map(k=>[k,after[k]-before[k]]));
    assert.ok(after.poolLiveBytes<=after.poolCapacityBytes);
    steps.push({client:client.id,position:i,transportBytes:volume()-bytes,...result,elapsedMs,...delta,payload:after.payloads.live,live:after.poolLiveBytes,grant:after.poolCapacityBytes});
    console.error(client.id,i,delta.products,delta.avoidedBytes,elapsedMs);
  }
  if(handoff&&!handoff.pins)transfer();
  const closing=performance.now();
  for(const client of clients)client.release();
  const {rows,ops,clients:active}=host.stats();
  assert.equal(active,0);
  source.close();
  const closeMicros=Math.ceil((performance.now()-closing)*1000);
  const rotations=telemetry.begin('prism.rotation');
  trace.getSpan(rotations.context).setAttributes(Object.fromEntries(
    Object.entries(rows.planes).map(([name,value])=>['prism.rotation.'+name,value])));
  rotations.end();
  const {spans}=await telemetry.snapshot();
  const rotation=spans.find(s=>s.name==='prism.rotation').attributes;
  const span=spans.find(s=>s.name==='prism.provider.admit');
  assert.equal(span.attributes['prism.provider.kappa'],provider);
  assert.equal(span.attributes['prism.requirements.distinct'],family.distinct);
  admission.attributes=span.attributes;
  assert.equal(rows.history.live+rows.payloads.live+rows.payloads.nodes,0);
  assert.equal(host.stats().ops.stateBytes,0);
  assert.equal(host.stats().rows.poolLiveBytes,0);
  if(handoff){
    const attributes=spans.filter(s=>s.name.startsWith('prism.frontier.')).map(s=>s.attributes);
    assert.equal(attributes.length,moves.length);
    return {name,demand,boundary,descriptor,rotation,steps,moves,attributes,checkpoint:source.stats(),
      released:{state:host.stats().ops.stateBytes,rows:host.stats().rows.poolLiveBytes}};
  }
  const task=(id,kind,micros,transportBytes,requires)=>({id,kind,micros,transportBytes,requires,lanes:['provider']});
  const tasks=[task('open','admission',admission.micros,0,[])];
  const previous=new Map();
  for(const {client,position,elapsedMs,transportBytes} of steps){
    const id=client+'/'+position;
    tasks.push(task(id,'transition',Math.ceil(elapsedMs*1000),transportBytes,[previous.get(client)??'open']));
    previous.set(client,id);
  }
  tasks.push(task('close','release',closeMicros,0,[...previous.values()]));
  const bytes=rows.poolPeakBytes+(capacity-rows.poolCapacityBytes);
  const schedule={resources:{provider:0},tasks,reservations:[{from:'open',through:'close',bytes}]};
  return {name,demand,plan,rotation,schedule,estimate:host.costs,module:reference.layers.guest,activation:reference.layers.activation,capacity,admission,
    checkpoint:source.stats(),text:identity(reference.text),layers:identity(reference.layers),steps,rows,ops,
    released:{state:host.stats().ops.stateBytes,rows:host.stats().rows.poolLiveBytes}};
}finally{
  for(const fd of owned.keys())closeSync(fd);
  if(!source.signal.aborted)source.close();
  await telemetry.shutdown();
}
}
if(import.meta.main)console.log(JSON.stringify(await measureFamily(process.argv[2],process.argv[3],[process.argv[4]??'direct']),null,2));
