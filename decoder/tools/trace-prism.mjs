// Collect a graph trajectory from the original admitted operand descriptions.
// No activation, selection or score is read from the comparison runtime.
import {openSync,writeSync,closeSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {importTrunk} from './import-trunk.mjs';
import {openShards,inheritedShards} from './trunk-reader.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {observations,contractRows,encodedArithmetic} from '../src/prism/transition.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import baseline from '../prism/trunk-native.json' with {type:'json'};
const [build,dir,grant]=process.argv.slice(2);
const files=grant?inheritedShards(JSON.parse(grant)):await openShards();
const map=openSync(join(dir,'prism.ndjson'),'w'),data=openSync(join(dir,'prism.bin'),'w');
try{
  const {spec,report}=await importTrunk(build);
  assert.deepEqual(report,profile);
  const module=readFileSync('dist/direct-graph.wasm'),activation=readFileSync('dist/nonlinear.wasm');
  const budget=process.availableMemory();
  const kernels=activationGraph(activation,budget,nonlinearLaws);
  const guest=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
  const rows=contractRows(guest,budget,encodedArithmetic);
  const graph=bindQwenText(spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
  const steps=[],residency=[];
  let offset=0,previous,logprob,scores;
  const watched=new Set(['hc_attn.residual','hc_ffn.residual','attention','memory',
    'key.rotary','query.rotary','index.rotary','value','output']);
  const run=graph.probe(rows,observations(watched,(label,result,stage)=>{
    const position=steps.length;
    const bytes=Buffer.from(result.buffer,result.byteOffset,result.byteLength);
    if(label==='output'){
      const high=result.reduce((a,b)=>Math.max(a,b),-Infinity);
      logprob=-Math.log(result.reduce((s,x)=>s+Math.exp(x-high),0));
      scores=kappa(bytes);
    }
    writeSync(map,JSON.stringify({position,stage,label,offset,words:result.length,bytes:bytes.length})+'\n');
    assert.equal(writeSync(data,bytes),bytes.length);
    offset+=bytes.length;
  }),files.signal,kernels);
  for(const {input} of baseline.rows){
    files.check();
    const {output,successor}=run(Uint32Array.of(input),previous);
    files.check();
    console.error('position',successor.position,output[0],logprob);
    steps.push({input,token:output[0],scores,logprob,predecessor:previous?.key??null,successor:successor.key});
    if(previous)run.release(previous);
    previous=successor;
    const {payloads,poolLiveBytes,poolCapacityBytes}=rows.stats();
    assert.ok(payloads.live<=poolLiveBytes&&poolLiveBytes<=poolCapacityBytes);
    residency.push(payloads.live);
  }
  run.release(previous);
  assert.equal(kernels.stats().stateBytes,0);
  const {history,payloads}=rows.stats();
  assert.equal(payloads.live+payloads.nodes,0);
  assert.equal(payloads.retired,payloads.acquired);
  assert.equal(history.live+history.snapshots,0);
  writeFileSync(join(dir,'prism.json'),JSON.stringify({binding:graph.binding,contraction:encodedArithmetic,
    wasm:kappa(module),activation:kappa(activation),laws:nonlinearLaws,stats:kernels.stats(),history,payloads,residency,steps},null,2));
}finally{files.close();closeSync(map);closeSync(data);}
