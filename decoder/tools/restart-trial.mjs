// The two evaluators have distinct address spaces. Only the trusted
// root and the next inputs cross the boundary outside the extent store.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {encodedProvider} from './encoded-provider.mjs';
import {directory} from './checkpoint-directory.mjs';
import {importTrunk} from './import-trunk.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import {inheritedShards,openShards} from './trunk-reader.mjs';
import cpu from '../prism/encoded-comparison.json' with {type:'json'};
import {activationGraph,activationLaws,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {observations,encodedArithmetic,contractRows} from '../src/prism/transition.mjs';

const [build,dir,lib,storage]=process.argv.slice(2);
const profileName=lib==='semantic'?'semantic-trunk':lib==='vtensor'?'provider-trajectory':null;
const control=profileName?JSON.parse(readFileSync('prism/'+profileName+'.json')):cpu;
function realize(){
  const capacity=process.availableMemory();
  if(!profileName)return encodedProvider(join(dir,'encoded.node'),lib,capacity);
  const laws=lib==='semantic'?nonlinearLaws:activationLaws;
  const module=readFileSync(lib==='semantic'?'dist/direct-graph.wasm':'dist/encoded-graph.wasm');
  const activation=readFileSync(lib==='semantic'?'dist/nonlinear.wasm':'dist/activation-graph.wasm');
  assert.equal(control.wasm,kappa(module));
  assert.equal(control.activation,kappa(activation));
  assert.deepEqual(control.laws,laws);
  assert.equal(control.contraction,encodedArithmetic);
  const guest=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
  return {rows:contractRows(guest,capacity,encodedArithmetic),contraction:encodedArithmetic,
    laws,kernels:activationGraph(activation,capacity,laws)};
}
const scope=identity({comparison:identity(control),prompt:control.tokens});
async function evaluate(pin,end){
  const started=performance.now();
  const files=inheritedShards(JSON.parse(process.argv[6]));
  try{
    const spec=JSON.parse(readFileSync(join(storage,'layout.json')));
    assert.equal(identity(spec.operands),profile.operands);
    assert.deepEqual(spec.parameters,profile.parameters);
    const {rows,contraction,kernels,laws}=realize();
    const graph=bindQwenText(spec,files.read,contraction,laws).greedy;
    assert.equal(graph.binding,control.binding);
    const lease=directory(storage,{scope,signal:files.signal,capacity:process.availableMemory(),
      authorize:({action,binding,subject})=>binding===graph.binding&&(action==='retain'?
        (subject===control.steps[end-1].successor||subject===prior):subject===pin)});
    let scores;
    const run=graph.probe(rows,observations(['output'],(label,value)=>{
      scores=kappa(new Uint8Array(value.buffer,value.byteOffset,value.byteLength));
    }),files.signal,kernels);
    files.check();
    const startupMs=performance.now()-started;
    const steps=[];
    let previous,token,restored,confirmed,prior;
    if(pin){
      const result=run.restore(pin,lease);
      previous=result.successor;
      token=result.output[0];
      const {reads,products}=run.stats();
      assert.equal(products,0);assert.equal(reads,0);
      assert.ok(previous.position<end);
      prior=previous.key;
      confirmed=run.retain(previous,lease);
      assert.equal(confirmed.address,pin);
      assert.equal(confirmed.costs.writes+confirmed.costs.reusedBytes+confirmed.costs.verifyMicros,0);
      assert.equal(previous.key,control.steps[previous.position].successor);
      assert.equal(token,control.steps[previous.position].token);
      restored={reads,products,equivalent:result.equivalent,bytes:result.payload,costs:result.costs};
    }
    const start=performance.now();
    for(let i=previous?previous.position+1:0;i<end;i++){
      files.check();
      const input=i<control.tokens.length?control.tokens[i]:token;
      scores=undefined;
      const {output,successor}=run(Uint32Array.of(input),previous);
      files.check();
      token=output[0];
      const step={input,token,predecessor:previous?.key??null,successor:successor.key,scores};
      for(const [name,v] of Object.entries(step))assert.equal(v,control.steps[i][name],name);
      steps.push(step);
      if(previous)run.release(previous);
      previous=successor;
    }
    const elapsedMs=performance.now()-start;
    const {reads,products,history:execution}=run.stats();
    assert.equal(execution.snapshots,0);
    const retained=end<control.steps.length?run.retain(previous,lease):undefined;
    run.release(previous);
    const {history,payloads}=run.stats();
    assert.equal(history.live+payloads.live+payloads.nodes,0);
    const residency=lib==='semantic'?kernels.stats():undefined;
    if(residency)assert.equal(residency.stateBytes,0);
    files.check();
    files.close();
    assert.equal(rows.stats().poolLiveBytes,0);
    return {steps,retained,restored,confirmed,reads,products,startupMs,elapsedMs,residency,history,payloads};
  }finally{files.close();}
}

// Compare the same authorized roots with and without a live adjacent
// continuation. Only this child receives both grants. Each execution uses
// the normal store and a new provider, and releases every requested root.
async function adjacent(pins){
  const files=inheritedShards(JSON.parse(process.argv[6]));
  const spec=JSON.parse(readFileSync(join(storage,'layout.json')));
  assert.equal(identity(spec.operands),profile.operands);
  assert.deepEqual(spec.parameters,profile.parameters);
  const {rows,kernels,contraction,laws}=realize();
  const graph=bindQwenText(spec,files.read,contraction,laws).greedy;
  assert.equal(graph.binding,control.binding);
  const lease=directory(storage,{scope,signal:files.signal,capacity:process.availableMemory(),
    authorize:({action,binding,subject})=>binding===graph.binding&&action!=='retain'&&pins.includes(subject)});
  const run=graph.probe(rows,undefined,files.signal,kernels);
  try{
    function get(i){
      const {successor,output,costs,payload}=run.restore(pins[i],lease);
      const expected=control.steps[control.tokens.length-1+i];
      assert.equal(successor.key,expected.successor);
      assert.equal(output[0],expected.token);
      return {successor,costs,payload,live:run.stats().payloads.live};
    }
    const first=get(0),second=get(1);
    run.release(first.successor);
    const remaining=run.stats().payloads.live;
    run.release(second.successor);
    assert.equal(run.stats().payloads.live,0);
    const separate=get(1);
    assert.deepEqual(second.successor,separate.successor);
    assert.equal(remaining,separate.live);
    assert.equal(separate.payload,second.payload);
    assert.equal(separate.costs.reusedBytes,0);
    assert.equal(second.costs.readBytes+second.costs.reusedBytes,separate.costs.readBytes);
    run.release(separate.successor);
    const {products,reads,payloads}=run.stats();
    assert.equal(payloads.live+payloads.nodes+products+reads,0);
    assert.equal(payloads.avoided,second.costs.reusedBytes);
    assert.equal(payloads.borrowed,separate.costs.reads-second.costs.reads);
    files.check();
    return {first,second,separate,remaining,payloads,reads,products};
  }finally{files.close();run.close();}
}

if(storage){
  // Both arguments are part of the public comparison. A pinned content
  // address is not an access grant, and no conversation travels over IPC.
  const [end,pin]=process.argv.slice(7);
  writeFileSync(join(storage,end+'.json'),JSON.stringify(end==='adjacent'?await adjacent(JSON.parse(pin)):await evaluate(pin,Number(end))),{flag:'wx',mode:0o600});
}else{
  const scratch=mkdtempSync(join(dir,'state.'));
  let owner;
  try{
    const started=performance.now();
    owner=await openShards();
    const {spec,report}=await importTrunk(build);
    assert.deepEqual(report,profile);
    owner.check();
    writeFileSync(join(scratch,'layout.json'),JSON.stringify(spec),{flag:'wx',mode:0o600});
    const authenticationMs=performance.now()-started;
    console.error('supervisor admitted checkpoint and layout',authenticationMs);
    function child(end,pin){
      const {stdio,receipts}=owner.grant();
      const args=[fileURLToPath(import.meta.url),build,dir,lib,scratch,JSON.stringify(receipts),String(end)];
      if(pin)args.push(pin);
      execFileSync(process.execPath,args,{stdio});
      owner.check();
      return JSON.parse(readFileSync(join(scratch,end+'.json'),'utf8'));
    }
    const before=child(control.tokens.length);
    console.error('prefix retained',before.products,'products',before.retained.costs.writtenBytes,'bytes');
    const resumes=[];
    let last=before;
    for(let end=control.tokens.length+1;end<=control.steps.length;end++){
      const after=child(end,last.retained.address);
      assert.equal(last.retained.equivalent,after.restored.equivalent);
      assert.equal(after.steps.length,1);
      console.error('resumed',end,'products',after.products,'linked',after.retained?.costs.linked);
      resumes.push(after);
      last=after;
    }
    assert.ok(resumes.length>0);
    const pins=[before,...resumes].flatMap(r=>r.retained?[r.retained.address]:[]);
    const overlap=lib==='semantic'&&pins.length>1?child('adjacent',JSON.stringify(pins.slice(0,2))):undefined;
    console.log(JSON.stringify({comparison:identity(control),scope,authenticationMs,before,resumes,overlap},null,2));
  }finally{owner?.close();rmSync(scratch,{recursive:true});}
}
