// Compare two trusted trees with no activation observer in either arm.
// Each executor owns fresh causal state and a fresh projection guest.
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {PerformanceObserver,constants} from 'node:perf_hooks';
import {trace} from '@opentelemetry/api';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {identity} from '../src/prism/intent.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openShards} from './trunk-reader.mjs';
import {importTrunk} from './import-trunk.mjs';
import expected from '../prism/prompt-demand.json' with {type:'json'};
import profile from '../prism/trunk.json' with {type:'json'};

const [build,previous]=process.argv.slice(2);
const telemetry=createTelemetry();
const files=await openShards();
try{
  const {spec,report}=await importTrunk(build);
  assert.deepEqual(report,profile);
  async function bind(root){
    const get=name=>import(pathToFileURL(join(root,'src/prism',name+'.mjs')));
    const {contractRows,encodedArithmetic}=await get('transition');
    const {activationGraph,nonlinearLaws}=await get('activation-graph');
    const {bindQwenText}=await get('trunk');
    const {runtime}=await get('decoder-admission');
    assert.equal(runtime,identity(await decoderRuntime(root)));
    const graph=bindQwenText(spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
    assert.equal(graph.binding,expected.binding);
    const guest=name=>readFileSync(join(root,'dist',name+'.wasm'));
    const rows=guest('direct-graph'),ops=guest('nonlinear');
    assert.equal(kappa(rows),expected.wasm);
    assert.equal(kappa(ops),expected.activation);
    const module=new WebAssembly.Module(rows);
    return {runtime,open(capacity,growth){
      const kernels=activationGraph(ops,capacity,nonlinearLaws);
      const wasm=new WebAssembly.Instance(module).exports;
      // The same instrumentation counts actual successful page extensions
      // for both versions without changing placement or the growth argument.
      const {memory}=wasm,extend=memory.grow.bind(memory);
      memory.grow=n=>{
        const before=memory.buffer.byteLength;
        const result=extend(n);
        growth.extensions++;
        growth.expanded+=memory.buffer.byteLength-before;
        return result;
      };
      return graph.probe(contractRows(wasm,capacity,encodedArithmetic),undefined,files.signal,kernels);
    }};
  }
  const prior=await bind(resolve(previous)),current=await bind(resolve('.'));
  assert.notEqual(prior.runtime,current.runtime);
  assert.equal(current.runtime,expected.runtime);
  const inputs=expected.prompt.map(id=>Uint32Array.of(id));
  const samples=[],capacity=process.availableMemory();
  const control=expected.samples.find(s=>s.prefix).boundaries;
  async function trial(version){
    files.check();
    const growth={extensions:0,expanded:0};
    const run=version.open(capacity,growth);
    const measured=[];
    async function phase(reference,action){
      const events=[];
      const watch=new PerformanceObserver(list=>events.push(...list.getEntries()));
      const before=run.stats(),initial={...growth};
      const op=telemetry.begin('prism.decoder.'+reference.name);
      try{
        watch.observe({entryTypes:['gc']});
        const start=performance.now();
        const value=action();
        const end=performance.now(),micros=Math.ceil((end-start)*1000);
        // Node publishes GC entries at an event-loop boundary. Exclude
        // setup, teardown, observer delivery and any inter-phase events.
        await new Promise(setImmediate);
        events.push(...watch.takeRecords());
        const gc={events:0,major:0,micros:0};
        for(const e of events)if(e.startTime>=start&&e.startTime<end){
          gc.events++;
          if(e.detail.kind===constants.NODE_PERFORMANCE_GC_MAJOR)gc.major++;
          gc.micros+=Math.round(e.duration*1000);
        }
        files.check();
        const {successor,output}=value,stats=run.stats();
        const delta=Object.fromEntries(['bytes','avoidedBytes','products','activations','hits'].map(k=>[k,stats[k]-before[k]]));
        const extensions=growth.extensions-initial.extensions,expanded=growth.expanded-initial.expanded;
        assert.equal(successor.key,reference.successor);
        assert.equal(output[0],reference.token);
        assert.equal(delta.hits,0);
        assert.equal(delta.products,reference.products);
        assert.equal(delta.bytes+delta.avoidedBytes,reference.bytes+reference.avoidedBytes);
        assert.equal(expanded,stats.linearBytes-before.linearBytes);
        if(version===current){
          assert.equal(extensions,stats.mapping.extensions-before.mapping.extensions);
          assert.equal(expanded,stats.mapping.expanded-before.mapping.expanded);
        }
        assert.ok(stats.poolPeakBytes<=capacity);
        trace.getSpan(op.context).setAttributes({'prism.decoder.runtime':version.runtime,
          'prism.decoder.products':delta.products,'prism.decoder.transport_bytes':delta.bytes,
          'prism.decoder.micros':micros,'prism.decoder.successor':successor.key,
          'prism.mapping.extensions':extensions,'prism.mapping.expanded':expanded,
          'prism.gc.events':gc.events,'prism.gc.major':gc.major,'prism.gc.micros':gc.micros});
        measured.push({name:reference.name,successor:successor.key,token:output[0],micros,
          ...delta,extensions,expanded,gc,poolPeakBytes:stats.poolPeakBytes});
        console.error(version===current?'current':'prior',reference.name,micros,delta.products,delta.bytes,extensions,gc.major,gc.micros);
        op.end();
        return value;
      }catch(error){op.end('error');throw error;}
      finally{watch.disconnect();}
    }
    try{
      const first=await phase(control[0],()=>run.prefill(inputs));
      const next=await phase(control[1],()=>run(first.output,first.successor));
      run.release(first.successor);
      run.release(next.successor);
      const {payloads,history,activation}=run.stats();
      assert.equal(payloads.live+history.live+activation.stateBytes,0);
      samples.push({runtime:version.runtime,measured});
    }finally{run.close();}
  }
  for(const version of [current,prior,prior,current])await trial(version);
  const {spans}=await telemetry.snapshot();
  const attributes=spans.filter(s=>s.name.startsWith('prism.decoder.')).map(s=>s.attributes);
  assert.equal(attributes.length,samples.length*control.length);
  console.log(JSON.stringify({comparison:identity(expected),node:process.version,v8:process.versions.v8,capacity,samples,attributes},null,2));
}finally{files.close();await telemetry.shutdown();}
