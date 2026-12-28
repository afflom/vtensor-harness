// Numerical comparison only. The native decoder supplies no inputs to
// Prism. The draft and target have different causal continuation roots.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {directory} from './checkpoint-directory.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {encodedArithmetic,executionFamily} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {bindQwenModel,openPrediction} from '../src/prism/prediction.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk} from './import-trunk.mjs';
import proof from '../prism/planes-trunk.json' with {type:'json'};

const [build,dir,domain,store,mode]=process.argv.slice(2);
assert.ok(['save','resume'].includes(mode));
const saved=mode==='resume'?JSON.parse(readFileSync(0)):null;
const bytes=x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength);
const module=readFileSync('dist/compiled-graph.wasm'),activation=readFileSync('dist/planes.wasm');
assert.equal(identity(await decoderRuntime('.')),runtime);
assert.equal(kappa(module),proof.wasm);
assert.equal(kappa(activation),proof.activation);
const files=await openTrunk(build,process.availableMemory());
try{
  const axes=new Map([['stream',['h']],['residual',['h','streams']]]).get(domain);
  const model=bindQwenModel(files.spec,files.read,encodedArithmetic,nonlinearLaws,axes);
  assert.equal(model.target.greedy.binding,proof.binding);
  assert.equal(model.heads.length,1);
  const [head]=model.heads;
  const consumed=new Set([...model.target.instances,...head.instances].flatMap(i=>i.addresses));
  assert.equal(consumed.size,files.spec.operands.length);
  const capacity=process.availableMemory()-head.columns.bytes;
  const reference=kappa(readFileSync('tools/prediction-reference.cpp'));
  const family=executionFamily([model.hidden,model.readout,...head.graphs]);
  const provider=family.describe(module,activation);
  const scope=identity({comparison:reference,model:model.binding,provider,subject:family.subject});
  const requirements=[...family.requirements,...head.columns.requirements];
  const evidence=requirements.map(r=>({requirement:r.key,receipt:identity({scope,key:r.key})}));
  const verify=(p,r,id)=>p===provider&&id===identity({scope,key:r.key});
  assert.equal(head.columns.eligible([{provider,evidence}],verify).length,1);
  const host=family.compare({capacity,module,activation,provider,evidence},verify,files.signal);
  const target=host.start(model.hidden),readout=host.start(model.readout);
  const steps=[];
  let checked,position,checkpoint,restore,winner;
  const scopeId=identity({reference,inputs:proof.tokens});
  const lease=authorized=>directory(store,{capacity,scope:scopeId,signal:files.signal,
    authorize:r=>r.binding===head.binding&&!r.verified&&r.scope===scopeId&&authorized(r)});
  function compare(name,x){
    const key=position+'.'+name,expected=readFileSync(join(dir,key)),actual=bytes(x);
    assert.ok(!Object.hasOwn(checked,name),key);
    assert.equal(actual.length,expected.length,key);
    if(!actual.equals(expected)){
      const i=x.findIndex((_,j)=>actual.readUInt32LE(j*4)!==expected.readUInt32LE(j*4));
      throw Error(key+' differs at '+i+' '+x[i]+' vs '+expected.readFloatLE(i*4));
    }
    if(name==='scores')winner=x.reduce((best,value,i)=>value>x[best]?i:best,0);
    checked[name]={words:x.length,digest:kappa(actual)};
  }
  const layer=name=>name+'-'+head.index;
  const watch=(part,label,x)=>{
    if(part===0&&label==='embedding')compare(layer('mtp_tok_embd'),x);
    if(part===0&&label==='normalized'){
      const repeated=new Float32Array(files.spec.parameters.streams*x.length);
      for(let i=0;i<repeated.length;i+=x.length)repeated.set(x,i);
      compare(layer('mtp_enorm'),repeated);
    }
    if(part===1&&label==='normalized')compare(layer('mtp_hnorm'),x);
    if(part===2&&label==='columns')compare(layer('mtp_eh_proj'),x);
    if(part===3&&label==='attention')compare(layer('attn_pregate'),x);
    if(part===4&&label==='mixed')compare('result_norm',x);
    if(part===4&&label==='output')compare('scores',x);
  };
  const draft=openPrediction(head,host,head.columns.bytes,files.signal,watch);
  let prior,last,previous;
  if(saved){
    const {pin}=saved.checkpoint;
    const fromStore=lease(r=>r.subject===pin.address&&['restore','consume'].includes(r.action));
    assert.throws(()=>draft.restore({...pin,binding:model.target.greedy.binding},fromStore),/Unbound/);
    assert.throws(()=>draft.restore({...pin,prediction:pin.prediction+1},fromStore),/Invalid continuation/);
    assert.throws(()=>draft.restore(pin,lease(()=>false)),/Unauthorized/);
    const before=files.stats(),products=host.stats().rows.products;
    last=draft.restore(pin,fromStore);
    previous=last.successor;
    assert.equal(previous.position,proof.tokens.length-1);
    assert.equal(kappa(bytes(last.residual)),saved.steps[previous.position].checked.hidden.digest);
    assert.equal(last.prediction,saved.steps[previous.position].prediction);
    restore={bytes:last.costs.readBytes,products:host.stats().rows.products-products,
      weightBytes:files.stats().transportBytes-before.transportBytes};
    assert.ok(restore.bytes>0);
    assert.equal(restore.products,0);
    assert.equal(restore.weightBytes,0);
  }
  for(const [i] of proof.steps.entries()){
    if(saved&&i<proof.tokens.length)continue;
    position=i;
    checked={};
    files.check();
    let token,residual;
    if(i<proof.tokens.length){
      const state=target(Uint32Array.of(proof.tokens[i]),prior);
      if(prior)target.release(prior);
      prior=state.successor;
      residual=state.output;
      compare('target',residual);
      token=proof.tokens[i+1];
      if(token===undefined){
        const out=readout(residual);
        token=out.output[0];
        readout.release(out.successor);
        assert.equal(token,proof.steps[i].token);
      }
    }else{
      token=last.prediction;
      residual=last.residual;
    }
    const result=draft.advance(token,residual,previous);
    files.check();
    compare('hidden',result.residual);
    const expected=[layer('mtp_tok_embd'),layer('mtp_enorm'),layer('mtp_hnorm'),layer('mtp_eh_proj'),
      layer('attn_pregate'),'result_norm','hidden','scores'];
    if(i<proof.tokens.length)expected.push('target');
    assert.deepEqual(Object.keys(checked).sort(),expected.sort());
    assert.equal(result.prediction,winner);
    assert.equal(result.successor.position,i);
    if(previous)draft.release(previous);
    steps.push({token,prediction:result.prediction,key:result.successor.key,checked});
    console.error(i,token,result.prediction);
    previous=result.successor;
    last=result;
    if(i+1===proof.tokens.length){
      const {pin,costs}=draft.retain(previous,lease(r=>r.action==='retain'&&r.subject===previous.key));
      checkpoint={pin,bytes:costs.writtenBytes};
    }
  }
  if(prior)target.release(prior);
  draft.release(previous);
  draft.close();
  target.close();
  readout.close();
  host.close();
  assert.equal(host.stats().rows.poolLiveBytes,0);
  assert.equal(host.stats().ops.stateBytes,0);
  assert.equal(host.stats().clients,0);
  if(saved){
    assert.equal(saved.binding,model.binding);
    assert.equal(saved.provider,provider);
    assert.equal(saved.reference,reference);
    assert.equal(saved.subject,family.subject);
    assert.deepEqual(steps,saved.steps.slice(proof.tokens.length));
    assert.equal(restore.bytes,saved.checkpoint.bytes);
    console.log(JSON.stringify({...saved,restore},null,2));
  }else console.log(JSON.stringify({checkpoint,runtime,provider,reference,domain,axes,
    join:head.columns.definition,requirements:identity(requirements),binding:model.binding,head:head.binding,
    target:model.target.greedy.binding,inputs:proof.tokens,subject:family.subject,operands:consumed.size,
    projection:head.columns.binding,scratch:head.columns.bytes,steps},null,2));
}finally{files.close();}
