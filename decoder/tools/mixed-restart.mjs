// The two evaluators have distinct address spaces. Only the trusted
// root and the next inputs cross the boundary outside the extent store.
import {decoderRuntime} from './decoder-runtime.mjs';
import {execFileSync} from 'node:child_process';
import {readdirSync,mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
// The operator supplies both trusted checkouts and a private scratch directory.
// This demonstration grants access only to the named public test trajectory.
const [build,dir,locations,storage]=process.argv.slice(2);
const roots=JSON.parse(locations).map(p=>resolve(p));
const end=Number(process.argv[7]);
const source=roots[0];
const load=(r,file)=>JSON.parse(readFileSync(join(r,file)));
const control=load(source,'prism/semantic-trunk.json');
assert.equal(roots.length,1+control.steps.length-control.tokens.length);
const root=storage?roots[end-control.tokens.length]:source;
const active=load(root,'prism/semantic-trunk.json');
for(const field of ['binding','contraction','laws','steps','tokens','comparisons'])
  assert.deepEqual(active[field],control[field],field);
const {kappa}=await import(join(root,'node_modules/prism-code/src/blake3.mjs'));
const {identity}=await import(join(root,'src/prism/intent.mjs'));
const {bindQwenText}=await import(join(root,'src/prism/trunk.mjs'));
const {directory}=await import(join(root,'tools/checkpoint-directory.mjs'));
const {importTrunk}=await import(join(root,'tools/import-trunk.mjs'));
const profile=load(root,'prism/trunk.json');
const {inheritedShards,openShards}=await import(join(root,'tools/trunk-reader.mjs'));
const {activationGraph,nonlinearLaws}=await import(join(root,'src/prism/activation-graph.mjs'));
const {rowImplementation}=await import(join(root,'src/prism/rows.mjs'));
const {encodedArithmetic,contractRows}=await import(join(root,'src/prism/transition.mjs'));
function realize(){
  const capacity=process.availableMemory();
  const laws=nonlinearLaws;
  const folder=join(root,'dist');
  const match=readdirSync(folder).filter(n=>n.endsWith('.wasm')).find(n=>kappa(readFileSync(join(folder,n)))===active.wasm);
  assert.ok(match,'Missing authorized guest');
  const module=readFileSync(join(folder,match));
  const activation=readFileSync(join(root,'dist/nonlinear.wasm'));
  assert.equal(active.wasm,kappa(module));
  assert.equal(active.activation,kappa(activation));
  assert.deepEqual(active.laws,laws);
  assert.equal(active.contraction,encodedArithmetic);
  const guest=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
  return {rows:contractRows(guest,capacity,encodedArithmetic),contraction:encodedArithmetic,
    laws,kernels:activationGraph(activation,capacity,laws)};
}
const scope=identity({purpose:'public continuation trial',binding:control.binding,prompt:control.tokens});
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
    const run=graph.probe(rows,(label,value)=>{
      if(label==='output')scores=kappa(new Uint8Array(value.buffer,value.byteOffset,value.byteLength));
    },files.signal,kernels);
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
      previous=successor;
    }
    const elapsedMs=performance.now()-start;
    const {reads,products}=run.stats();
    const retained=end<control.steps.length?run.retain(previous,lease):undefined;
    const artifact=active.activation;
    const runtime=identity(await decoderRuntime(root));
    files.check();
    files.close();
    assert.equal(rows.stats().poolLiveBytes,0);
    return {steps,retained,restored,confirmed,reads,products,startupMs,elapsedMs,artifact,projection:active.wasm,rowImplementation,runtime};
  }finally{files.close();}
}

if(storage){
  // Both arguments are part of the public comparison. A pinned content
  // address is not an access grant, and no conversation travels over IPC.
  const [end,pin]=process.argv.slice(7);
  writeFileSync(join(storage,end+'.json'),JSON.stringify(await evaluate(pin,Number(end))),{flag:'wx',mode:0o600});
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
      const args=[fileURLToPath(import.meta.url),build,dir,locations,scratch,JSON.stringify(receipts),String(end)];
      if(pin)args.push(pin);
      execFileSync(process.execPath,args,{stdio,cwd:roots[end-control.tokens.length]});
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
    console.log(JSON.stringify({comparison:identity(control),scope,authenticationMs,before,resumes},null,2));
  }finally{owner?.close();rmSync(scratch,{recursive:true});}
}
