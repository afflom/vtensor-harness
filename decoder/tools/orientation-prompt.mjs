// Private comparison. Only the parent supplies the approved root to the
// reader. Numerical checks never supply the next activation.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,openSync,closeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {inference} from '../src/prism/inference.mjs';
import {returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {readHeader} from '../src/prism/gguf.mjs';
import dictionary from '../prism/lexicon.json' with {type:'json'};
import {openTrunk} from './import-trunk.mjs';
import {directory} from './checkpoint-directory.mjs';
import planeSources from '../prism/planes-runtime.json' with {type:'json'};
import {runtime} from '../src/prism/decoder-admission.mjs';
import profile from '../prism/coverage-profile.json' with {type:'json'};
import reference from '../prism/prompt-demand.json' with {type:'json'};
import compiled from '../prism/planes-trunk.json' with {type:'json'};
import oriented from '../prism/orientation-trunk.json' with {type:'json'};

const [,script,build,fixture,root,job]=process.argv;
const benchmark=build==='--benchmark';
const variant=benchmark?fixture:process.env.PRISM_COMPARISON??'oriented';
assert.ok(['oriented','grouped'].includes(variant));
const prefix='prism.'+(variant==='oriented'?'orientation':variant)+'.';
const load=name=>JSON.parse(readFileSync(name));
const records={compiled,[variant]:variant==='oriented'?oriented:
  load(benchmark?'prism/grouped-trunk.json':process.env.PRISM_GROUPED_PROOF)};
const witness=benchmark?load('prism/'+(variant==='oriented'?'orientation':variant)+'-prompt.json'):null;
if(benchmark){
  assert.equal(witness.runtime,identity(planeSources));
  assert.equal(witness.reference,reference.reference);
  assert.equal(kappa(readFileSync('src/prism/gguf.mjs')),dictionary.reader);
}
// Reverse calibration order on the distribution run to expose cache effects.
const names=Object.keys(records);
if(benchmark)names.reverse();
const read=name=>readFileSync(join(fixture,name));
const prompt=benchmark?witness.prompt:read('inputs.txt').toString().trim().split(/\s+/).map(Number);
assert.ok(prompt.length&&prompt.every(n=>Number.isSafeInteger(n)&&n===Uint32Array.of(n)[0]));
const demand=identity({runtime,binding:profile.binding,prompt,continuation:'greedy',
  host:[process.platform,process.arch,process.versions.v8],initial:'empty'});
const scope=identity({demand,comparison:profile.requirements});
const elapsed=start=>Math.ceil((performance.now()-start)*1000);

async function measure({candidates,prices,pin,save}){
  assert.equal(identity(await decoderRuntime('.')),runtime);
  assert.equal(kappa(readFileSync('tools/prompt-reference.cpp')),reference.reference);
  const sdk=createTelemetry(),begin=performance.now();
  const files=await openTrunk(benchmark?readHeader:build,process.availableMemory());
  let host;
  try{
    const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
    assert.equal(graph.binding,profile.binding);
    assert.equal(identity(graph.requirements),profile.requirements);
    assert.equal(identity(files.report),profile.profile);
    const family=inference([graph],[files]),capacity=process.availableMemory();
    const activation=readFileSync('dist/planes.wasm'),claims=new Map();
    const offers=candidates.map(name=>{
      const proof=records[name],module=readFileSync('dist/'+name+'-graph.wasm');
      assert.deepEqual(proof,{...compiled,wasm:kappa(module)});
      assert.equal(proof.activation,kappa(activation));
      assert.equal(proof.binding,graph.binding);
      const provider=family.describe(module,activation);
      assert.ok(!claims.has(provider));
      claims.set(provider,{name,receipt:identity(proof)});
      return {module,activation,capacity};
    });
    const issue=request=>{
      assert.equal(request.binding,graph.binding);
      assert.equal(request.requirements,profile.requirements);
      assert.equal(request.scope,'comparison');
      return {...request,receipt:claims.get(request.provider).receipt,signal:files.signal};
    };
    const price=descriptor=>{
      const prior=prices.find(p=>p.descriptor.provider===descriptor.provider);
      assert.equal(prior.demand,demand);
      assert.deepEqual({...prior.descriptor,capacity},descriptor);
      return prior.schedule;
    };
    const preparation={micros:elapsed(begin),transportBytes:files.stats().transportBytes};
    const opening=performance.now();
    if(prices)host=family.selectBound({offers,issue,price,scope:'comparison',signal:files.signal});
    else{
      assert.equal(offers.length,1);
      host=family.calibrate(offers[0],issue,files.signal);
    }
    let scores,retained;
    const watch=returnedObservations(['output'],(_,x)=>{assert.equal(scores,undefined);scores=x;});
    const cursor=host.start(graph,watch,files.signal);
    const admission=elapsed(opening);
    function lease(key){
      return directory(root,{scope,signal:files.signal,capacity,authorize:r=>
        r.binding===graph.binding&&r.scope===scope&&!r.verified&&(pin?
          r.subject===pin.address&&['restore','consume'].includes(r.action):
          save&&r.subject===key&&r.action==='retain')});
    }
    const events=[];
    function step(kind,execute){
      const op=sdk.begin(prefix+kind);
      try{
        scores=undefined;
        const a=cursor.stats(),before=files.stats(),start=performance.now();
        const result=execute(),micros=elapsed(start),b=cursor.stats();
        const e={kind,micros,position:result.successor.position,successor:result.successor.key,
          token:result.output[0],transportBytes:files.stats().transportBytes-before.transportBytes};
        for(const k of ['reads','bytes','products','avoidedBytes','hits'])e[k]=b[k]-a[k];
        assert.equal(e.hits,0);
        if(kind==='restore'){
          assert.equal(scores,undefined);
          assert.equal(e.reads+e.products+e.transportBytes,0);
          assert.equal(e.successor,pin.successor);
          assert.equal(result.equivalent,pin.equivalent);
          assert.equal(e.token,pin.token);
          e.stateBytes=result.costs.readBytes;
        }else{
          const bytes=Buffer.from(scores.buffer,scores.byteOffset,scores.byteLength);
          e.scores=kappa(bytes);e.words=scores.length;
          if(benchmark){
            const native=witness.selected.events.find(event=>event.kind===kind);
            assert.equal(e.words,native.words);
            assert.equal(e.scores,native.scores);
            assert.equal(e.successor,native.successor);
          }else assert.ok(bytes.equals(read(kind+'.logits')),kind+' disagrees with native');
          assert.equal(e.token,scores.reduce((best,x,i)=>x>scores[best]?i:best,0));
        }
        events.push(e);
        trace.getSpan(op.context).setAttributes({'prism.provider':host.provider,
          ...Object.fromEntries(Object.entries(e).map(([k,v])=>[prefix+k,v]))});
        op.end();
        console.error(claims.get(host.provider).name,kind,micros,e.products,e.transportBytes);
        return result;
      }catch(error){op.end('error');throw error;}
    }
    const first=pin?step('restore',()=>cursor.restore(pin.address,lease())):
      step('prompt',()=>cursor.prefill(prompt.map(id=>Uint32Array.of(id))));
    if(save){
      const successor=first.successor.key;
      const {address,equivalent,costs}=cursor.retain(lease(successor));
      retained={address,equivalent,successor,token:first.output[0],costs};
    }
    step('continuation',()=>cursor.advance(first.output));
    const {rows}=host.stats(),closing=performance.now();
    cursor.close();host.close();
    const release=elapsed(closing);
    const end=host.stats();
    assert.equal(end.clients+end.ops.stateBytes+end.rows.poolLiveBytes,0);
    const {spans}=await sdk.snapshot();
    const attributes=spans.filter(s=>s.name.startsWith(prefix)).map(s=>s.attributes);
    assert.equal(attributes.length,events.length);
    // Calibration excludes the independent native oracle and the common
    // source setup. Only uninterrupted cold runs supply prices.
    let schedule;
    if(!pin&&!save){
      const tasks=[];
      function record(kind,micros,transportBytes){
        tasks.push({id:kind,kind,micros,transportBytes,lanes:['provider'],requires:tasks.length?[tasks.at(-1).id]:[]});
      }
      record('open',admission,0);
      for(const e of events)record(e.kind,e.micros,e.transportBytes);
      record('close',release,0);
      const bytes=rows.poolPeakBytes+capacity-rows.poolCapacityBytes;
      schedule={resources:{provider:0},tasks,reservations:[{from:'open',through:'close',bytes}]};
    }
    return {...claims.get(host.provider),descriptor:host.coverage.descriptor,demand,preparation,
      admission,events,release,attributes,schedule,estimate:host.costs,retained};
  }finally{host?.close();files.close();await sdk.shutdown();}
}
if(job){
  console.log(JSON.stringify(await measure(JSON.parse(job))));
}else{
  const area=mkdtempSync(join(tmpdir(),'prism-orientation-'));
  try{
    const run=request=>{
      const path=join(area,'observation');
      const fd=openSync(path,'w',0o600);
      try{
        execFileSync(process.execPath,[script,build,fixture,area,JSON.stringify(request)],
          {stdio:['ignore',fd,'inherit']});
      }finally{closeSync(fd);}
      return JSON.parse(readFileSync(path));
    };
    const prices=names.map(name=>run({candidates:[name]}));
    const selected=run({candidates:names,prices,save:true});
    const resumed=run({candidates:names.filter(n=>n!==selected.name),pin:selected.retained});
    for(const row of [...prices,selected,resumed]){
      for(const [i,event] of row.events.entries()){
        const expected=prices[0].events[i];
        for(const key of ['successor','token','position'])assert.equal(event[key],expected[key]);
        if(event.kind!=='restore')assert.equal(event.scores,expected.scores);
      }
    }
    console.log(JSON.stringify({prompt,demand,runtime,scope,reference:reference.reference,
      prices,selected,resumed},null,2));
  }finally{rmSync(area,{recursive:true,force:true});}
}
