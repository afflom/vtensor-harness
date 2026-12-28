// Open reference files only after all streams finish and the provider closes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openCompletion,line} from './complete.mjs';
import {directory} from './checkpoint-directory.mjs';
import {openOperands} from './import-trunk.mjs';
import lexical from '../prism/lexicon.json' with {type:'json'};

const [kind,dir,...inputs]=process.argv.slice(2);
assert.ok(['portable','node','resume','dialogue','warm'].includes(kind)&&inputs.length);
const grant=['resume','warm'].includes(kind)?JSON.parse(readFileSync(0,'utf8')):undefined;
const sdk=createTelemetry(),{signal}=new AbortController();
const raw=name=>readFileSync(join(dir,name));
assert.equal(identity(await decoderRuntime('.')),runtime);
let bundle;
async function portable(){
  const outfile=resolve(dir,'portable-text.mjs');
  const {metafile}=await build({entryPoints:['src/prism/text-provider.mjs'],platform:'browser',
    bundle:true,format:'esm',metafile:true,preserveSymlinks:true,outfile});
  assert.ok(Object.values(metafile.outputs).every(o=>o.imports.length===0));
  bundle=kappa(readFileSync(outfile));
  const {openTextProvider}=await import(pathToFileURL(outfile));
  const module=readFileSync('dist/compiled-graph.wasm'),activation=readFileSync('dist/planes.wasm');
  const capacity=process.availableMemory();
  const files=await openOperands(capacity,signal);
  return openTextProvider({files,module,activation,capacity,telemetry:sdk});
}
const start=performance.now(),model=kind==='node'?await openCompletion(sdk,signal):await portable();
const opening={micros:Math.ceil((performance.now()-start)*1000),
  transport:model.stats().storage.transportBytes,reserved:model.reserved,capacity:model.capacity};
const requests=[];
const live=kind==='dialogue'?model.conversation(signal):undefined;
const scope=identity({comparison:'raw text continuation'});
let checkpoint;
function state(permit){
  return directory(join(dir,'state'),{scope,capacity:model.capacity-model.reserved,signal,
    authorize:r=>!r.verified&&r.scope===scope&&permit(r)});
}
try{
  for(const name of inputs){
    const prompt=raw(name).toString('utf8');
    const ids=[],steps=[],scores=[];
    const observe={input:id=>ids.push(id),scores(step,row){
      assert.equal(step.position,ids.length-1+steps.length);
      scores.push(Buffer.from(row.buffer,row.byteOffset,row.byteLength));
    }};
    const base=model.stats(),begin=performance.now();
    let text='',visible;
    const retain=kind==='node'&&name==='python'?{
      store:state(r=>r.action==='retain'),commit(value){checkpoint=value;}
    }:undefined;
    const resume=grant&&name==='next'?{...grant,store:state(r=>['restore','consume'].includes(r.action)&&
      r.subject===grant.pin.address&&r.prefix===grant.prefix)}:undefined;
    for(const step of (live??model).generate(prompt,{signal,stop:line,observe,retain,resume})){
      text+=step.text;
      const micros=Math.ceil((performance.now()-begin)*1000);
      if(text.length&&visible===undefined)visible=micros;
      steps.push({...step,micros});
      console.error(kind,name,step.position,step.token,micros);
    }
    const micros=Math.ceil((performance.now()-begin)*1000),end=model.stats();
    assert.equal(end.clients,live?1:0);
    const counters={micros,visible,products:end.rows.products-base.rows.products,
      transport:end.storage.transportBytes-base.storage.transportBytes,peak:end.rows.poolPeakBytes,
      reads:end.rows.reads-base.rows.reads,reused:end.rows.reused-base.rows.reused};
    assert.ok(counters.peak<=end.rows.poolCapacityBytes);
    requests.push({name,prompt,ids,steps,scores,text,counters});
  }
}finally{
  live?.close();
  assert.equal(model.stats().clients,0);
  model.close();
}
const {rows,ops,clients}=model.stats();
const released=rows.poolLiveBytes+ops.stateBytes+clients;
assert.equal(released,0);
const {spans}=await sdk.snapshot();
await sdk.shutdown();
const attributes=spans.map(s=>s.attributes);
const result=[];
for(const {name,prompt,ids,steps,scores,text,counters} of requests){
  const read=file=>raw(join(name+'.native',file));
  const ordinals=file=>read(file+'.txt').toString('utf8').trim().split(/\s+/).map(Number);
  assert.deepEqual(ids,ordinals('inputs'));
  assert.deepEqual(steps.map(s=>s.token),ordinals('tokens'));
  assert.equal(text,read('completion.txt').toString('utf8'));
  assert.equal(steps.length,scores.length);
  const records=steps.map((step,i)=>{
    const row=scores[i];
    assert.equal(row.byteLength,lexical.count*Float32Array.BYTES_PER_ELEMENT);
    assert.ok(row.equals(read(step.position+'.target')));
    const entry=attributes.shift();
    assert.ok(entry&&entry['prism.completion.binding']===model.binding);
    return {...step,scores:kappa(row),words:lexical.count,telemetry:entry};
  });
  result.push({prompt,ids,text,counters,steps:records});
}
assert.equal(attributes.length,0);
console.log(JSON.stringify({kind,bundle,runtime,lexicon:identity(lexical),binding:model.binding,
  provider:model.provider,receipt:model.receipt,reference:kappa(readFileSync('tools/verification-reference.cpp')),
  opening,checkpoint,grant,requests:result,released},null,2));
