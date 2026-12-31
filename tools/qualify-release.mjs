// Resolve a prepared build in an isolated checkout. None of these drivers
// can install a package, restart the user's listener or publish a release.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {closeSync,mkdirSync,openSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest,qualify} from './qualification.mjs';
import {check,issue,writeRecord} from './qualify-flows.mjs';
import {measureListener,priorPages} from './qualify-api.mjs';
import {checkTeams} from './workspace/admission.mjs';
import {patchSet} from './release-contract.mjs';
import {verifyModule} from './worker-identity.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {product} from '../src/prism/qwen.mjs';
import model from '../prism/harness-model.json' with {type:'json'};

const read=file=>JSON.parse(readFileSync(file,'utf8'));
const dir='.local/qualification';
const binary='.local/'+model.facets.desiredState.runtime.native.artifact;
const emitted='.local/build/sea/host.uorc.gz';
const path=name=>'prism/'+name+'.json';
const root=product.root;
const cli=(script,...args)=>[process.execPath,'tools/'+script+'.mjs',...args];
const shared=['tools/qualify-release.mjs','tools/qualification.mjs','tools/qualify-flows.mjs'];
async function execute([program,...args],{log,output,cwd,guard}={}){
  const handles=[];
  function target(file){
    if(!file)return 'inherit';
    const fd=openSync(file,'w',0o600);
    handles.push(fd);
    return fd;
  }
  try{
    const std=target(log);
    const child=spawn(program,args,{cwd,stdio:['ignore',output?target(output):std,std],
      env:{...process.env,...guard}});
    const [code,signal]=await once(child,'close');
    if(code!==0)throw Error([program,...args].join(' ')+' failed ('+(signal??code)+') '+(log??''));
  }finally{for(const fd of handles)closeSync(fd);}
}

async function json(command,options={}){
  const output=join(dir,randomUUID()+'.json');
  try{await execute(command,{...options,output});return read(output);}
  finally{rmSync(output,{force:true});}
}

function belongs(value){
  assert.equal(value.modelKappa,modelKappa,'Wrong application witness');
  if('weights' in value)assert.equal(value.weights,root);
}

export async function measure(build){
  mkdirSync(dir,{recursive:true});
  assert.equal(patchSet(),model.facets.desiredState.runtime.patchKappa);
  const executableSha256=await digest(binary);
  const verified=await json([binary,'--verify']);
  belongs(verified);
  assert.equal(verified.weights,root);
  const log=join(dir,'numerical.log');
  const report='.local/qwen-comparison.json';
  const worker=verifyModule(build,modelKappa);
  assert.deepEqual(read(path('worker')),worker);
  const wasmSha256=await digest(join(build,'esm/wasm/wllama.wasm'));
  const overlay=join(build,'examples/main/overlay/src/lib/wllama');
  const assets=[join(build,'check-gguf.mjs'),...['startup.mjs','weight-reader.mjs','shards.mjs','harness.wasm']
    .map(file=>join(overlay,file))];
  const provider={modelKappa,executableSha256,worker,wasmSha256,verified,grant:process.env.MEMORY_GRANT,
    assets:await Promise.all(assets.map(digest)),
    node:process.version,platform:process.platform,arch:process.arch};
  function linked(value){
    belongs(value);
    assert.equal(value.executableSha256,executableSha256);
  }
  function compare(value){
    linked(value);
    assert.equal(value.workerSha256,worker.moduleSha256);
    assert.equal(value.wasmSha256,wasmSha256);
  }
  const probe=(name,driver,args,requires=[],verify=belongs)=>({
    requires,inputs:['tools/'+driver+'.mjs'],outputs:[path(name)],parameters:args,
    async run(){
      const data=await json(cli(driver,...args));
      verify(data);
      writeRecord(path(name),data);
    },
    validate(){verify(read(path(name)));}
  });
  const rules={
    replacement:probe('replacement','check-replacement',[build]),
    activations:{
      inputs:['tools/check-activations.mjs','native/check-activations.cpp',join(build,'libprism_activations.a'),
        '.local/build/provider/release/libvtensor_backend.so'],
      outputs:[path('activations')],
      async run(){
        const result='.local/qwen-activations.json';
        rmSync(result,{force:true});
        await execute(cli('check-activations',build));
        const data=read(result);
        belongs(data);
        writeRecord(path('activations'),data);
      },
      validate(){belongs(read(path('activations')));}
    },
    trunk:probe('trunk-native','trunk-native',[],[],linked),
    reductions:{
      requires:['trunk'],
      inputs:['tools/check-dot.sh','tools/dot-profile.mjs','tools/dot-profile.patch',
        'tools/decoder-reference.cpp','tools/trunk-reference.hpp','tools/attention-reference.hpp','tools/dot-profile.hpp'],
      outputs:[path('queue-dot')],
      async run(){
        const data=await json(['bash','tools/check-dot.sh',build]);
        writeRecord(path('queue-dot'),data);
      }
    },
    ...protocolRules(),
    numerical:{
      inputs:['tools/check-qwen.mjs','tools/probe-browser.mjs','tools/check-locality.mjs',emitted],
      outputs:[path('verification'),log],
      async run(){
        rmSync(report,{force:true});
        await execute(cli('check-qwen',build),{log});
        const data=read(report);
        compare(data);
        writeRecord(path('verification'),data);
      },
      validate(){compare(read(path('verification')));}
    },
    lifetime:probe('lifetime','audit-lifetime',[build,log],['numerical']),
    answer:probe('answer-trial','check-fulfillment',[binary],[],linked),
    context:probe('context-comparison','check-context',[build],[],value=>{
      belongs(value);assert.equal(value.wasmSha256,wasmSha256);
    }),
  };
  for(const rule of Object.values(rules))rule.inputs.push(...shared);
  rules.answer.inputs.push('tools/agent.mjs');
  return qualify(rules,{dir,provider,observe:(id,status)=>console.error(status,id)});
}

export function protocolRules(){
  // Stress the client boundary with the observed cost of a real handoff.
  // The fixture tests ordering only. It cannot satisfy a numerical gate.
  return {settlement:{
    inputs:['tools/check-opencode-settlement.mjs','tools/opencode.mjs',path('lane-recovery')],
    async run(){
      const delay=read(path('lane-recovery')).next.resolvedMs;
      const output=join(dir,'opencode.jsonl');
      await execute(cli('check-opencode-settlement',String(delay)),{output});
      const turns=readFileSync(output,'utf8').trim().split('\n').map(line=>JSON.parse(line));
      assert(turns.length>1&&turns.at(-1).extendsPrefix);
      const driver=await digest('tools/check-opencode-settlement.mjs');
      writeRecord(path('opencode-transport'),{modelKappa,fixture:true,driver,turns});
    }
  }};
}

export async function flows(){
  mkdirSync(dir,{recursive:true});
  const {request:compute}=await import('./computation-contract.mjs');
  const {request:continuity}=await import('./continuity-contract.mjs');
  const {execution,flowControl}=model.facets.desiredState;
  const wasm=read(path('emission')).wasm;
  const sequence=execution.sequence.steps;
  check({action:'create',initialCredits:flowControl.initialCredits,steps:sequence.map((id,i)=>({
    id,payloadKappa:i?wasm.blake3:modelKappa,requires:i?[sequence[i-1]]:[]
  }))},read(path('flow')));
  const files=new Map();
  let spec;
  async function seal(name,plan){
    const record=await issue(plan);
    for(const {checkpoint:c} of [...(record.prior??[]),record]){
      spec??=c.specVersion;
      assert.equal(c.specVersion,spec,'Console edition changed during verification');
      assert.equal(c.admissionKernelVersion,wasm.admissionKernelVersion);
    }
    const file=path(name+'-flow');
    files.set(file,readFileSync(file));
    writeRecord(file,record);
    console.error('verified',name,plan.steps.length,spec);
    return record;
  }
  try{
    await seal('computation',compute);
    await seal('continuity',continuity);
    // The next compiler reads the exact bytes of its parent receipts.
    await seal('extent',(await import('./extent-contract.mjs')).request);
    const production=await seal('production',(await import('./leaf-contract.mjs')).requests.production);
    const manifest='decoder/distribution.json';
    files.set(manifest,readFileSync(manifest));
    writeRecord(manifest,{...read(manifest),host:production.checkpoint.checkpointKappa});
    const folder=resolve(dir,randomUUID());
    try{
      await execute(cli('assemble-decoder',folder));
      const {symlinkSync}=await import('node:fs');
      symlinkSync(resolve('node_modules'),join(folder,'node_modules'),'dir');
      const plan=await json([process.execPath,'--input-type=module','-e',
        "import {request} from './tools/distribution.mjs';console.log(JSON.stringify(request()))"],{cwd:folder});
      const decoded=await issue(plan);
      const records=[...(decoded.prior??[]),{checkpoint:decoded.checkpoint,verification:decoded.verification}];
      for(const {checkpoint:c} of records){
        assert.equal(c.specVersion,spec);
        assert.equal(c.admissionKernelVersion,wasm.admissionKernelVersion);
      }
      const record='prism/decoder-receipts.json';
      writeRecord(join(folder,record),records);
      await execute(cli('distribution'),{cwd:folder});
      writeRecord('decoder/'+record,records);
    }finally{rmSync(folder,{recursive:true,force:true});}
  }catch(error){
    for(const [file,bytes] of files){
      writeFileSync(file,bytes);
    }
    throw error;
  }
}

if(import.meta.main&&process.argv[2]==='seal'){
  assert.equal(process.argv.length,3);
  // The test suite checks the assembled package as well as the service.
  await flows();
  await execute(['npm','test']);
}else if(import.meta.main){
  const [phase,tree,base,observations,trace]=process.argv.slice(2);
  assert(tree&&base&&observations&&trace,'Expected prepared browser tree, control checkout, prior Pages result and trace');
  const build=resolve(tree),baseline=resolve(base),pages=resolve(observations),log=resolve(trace);
  assert.notEqual(baseline,resolve('.'),'Use an isolated candidate checkout');
  priorPages(baseline,pages,log);
  const grant=Number(process.env.MEMORY_GRANT);
  assert(Number.isSafeInteger(grant)&&grant>0,'Missing physical provider grant');
  const options={dir,provider:{modelKappa,binary:await digest(binary),grant},observe:(id,status)=>console.error(status,id)};
  if(phase==='measure'){
    await measure(build);
    await execute([process.execPath,'--test','test/pages.test.mjs','test/lifetime.test.mjs']);
  }else if(phase==='teams'){
    await qualify({teams:{
      inputs:[...shared,'tools/check-teams.mjs',path('verification'),emitted],
      outputs:[path('teams')],
      async run(){
        belongs(read(path('verification')));
        const data=await json(cli('check-teams'));
        belongs(data);
        writeRecord(path('teams'),data);
      },
      validate(){
        const trial=read(path('teams'));
        belongs(trial);
        checkTeams(trial);
      }
    }},options);
  }else{
    assert.equal(phase,'listener');
    await qualify({listener:{
    inputs:['tools/qualify-api.mjs',...shared,'tools/check-responses.mjs','tools/check-stream-sharing.mjs',
      'tools/observe-service.py','tools/check-concurrent.mjs',pages,log,join(baseline,'prism/protocol-checks.json')],
    outputs:['tool-sharing','protocol-checks','stream-sharing','concurrent'].map(path),
    run:()=>measureListener({baseline,pages,log,binary,grant,modelKappa,json}),
    validate(){
      belongs(read(path('tool-sharing')).candidate);
      belongs(read(path('protocol-checks')).toolRoundTrip);
      belongs(read(path('stream-sharing')));
      belongs(read(path('concurrent')));
    }
    }},options);
  }
}
