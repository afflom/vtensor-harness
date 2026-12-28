// Independent source-level equations and Prism receive only the checkpoint
// and the prompt. Each application advances from its own causal state.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {contractRows} from '../src/prism/transition.mjs';
import {openExtents} from './extent-reader.mjs';
import {importMuse} from './import-muse.mjs';
import archive from '../prism/muse/headers.json' with {type:'json'};
import architecture from '../prism/muse/architecture.json' with {type:'json'};

export function fixture(dir,model,reader,tokens,positions){
  const t=model.config.text_config;
  const write=(name,lines)=>writeFileSync(join(dir,name+'.txt'),lines.join('\n')+'\n');
  mkdirSync(join(dir,'reference'));
  const stdio=['ignore','inherit','inherit'];
  write('sources',reader.layout().flatMap(({sha256,fd,frames})=>[
    [sha256,stdio.push(fd)-1,frames?.length??0].join(' '),
    ...(frames??[]).map(({at,offset,bytes,size})=>[at,offset,bytes,size].join(' '))]));
  const parameters=[];
  for(const file of model.files)for(const [name,tensor] of Object.entries(file.tensors)){
    if(!(name.startsWith('model.language_model.')||name==='lm_head.weight'))continue;
    assert.equal(tensor.dtype,'BF16');
    assert.ok(tensor.shape.length===1||tensor.shape.length===2);
    const [width,rows=1]=tensor.shape.toReversed();
    parameters.push([name,file.sha256,file.headerBytes+tensor.data_offsets[0],width,rows].join(' '));
  }
  write('parameters',parameters);
  const settings={heads:t.num_attention_heads,d:t.head_dim,groups:t.num_key_value_heads,
    epsilon:t.rms_norm_eps,postEpsilon:t.post_norm_eps,queryScale:t.qk_scale_factor,
    multiplier:t.output_multiplier,cap:t.final_logit_softcapping,layers:t.num_hidden_layers};
  for(const [i,kind] of t.layer_types.entries()){
    settings['theta'+i]=t.layer_rope_theta[i];
    settings['window'+i]=kind==='sliding_attention'?t.sliding_window:0;
  }
  write('settings',Object.entries(settings).map(pair=>pair.join(' ')));
  write('prompt',[[positions,...tokens].join(' ')]);
  return stdio;
}

export function compare(model,folder,source,oracle,tokens,positions){
  const dir=resolve(folder),expected=join(dir,'reference');
  assert.ok(Number.isSafeInteger(positions)&&tokens.length&&positions>tokens.length);
  const reader=openExtents(model.files,source);
  try{
    const {greedy,logits}=importMuse(model).bindText(reader.read);
    const stdio=fixture(dir,model,reader,tokens,positions);
    reader.check();
    execFileSync(resolve(oracle),[],{cwd:dir,stdio});
    reader.check();
    const pending=new Set(readdirSync(expected));
    const module=readFileSync('dist/decoder.wasm');
    const wasm=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
    const capacity=process.availableMemory();
    const dot=contractRows(wasm,capacity);
    const steps=[],lifetime=[];
    let previous,token,samples;
    const run=greedy.probe(dot,(label,result,stage)=>{
      const name=[steps.length,stage,label].join('.');
      assert.ok(pending.delete(name),'Unexpected observation '+name);
      const data=Buffer.from(result.buffer,result.byteOffset,result.byteLength);
      const actual=readFileSync(join(expected,name));
      assert.equal(data.length,actual.length,name);
      if(!data.equals(actual)){
        const i=Math.floor(data.findIndex((x,i)=>x!==actual[i])/result.BYTES_PER_ELEMENT);
        throw Error(name+' differs at word '+i);
      }
      samples.push({stage,label,words:result.length,digest:kappa(data)});
    },reader.signal);
    for(let pos=0;pos<positions;pos++){
      const input=pos<tokens.length?tokens[pos]:token;
      reader.check();
      samples=[];
      const start=performance.now();
      const {successor,output}=run(Uint32Array.of(input),previous);
      const ms=performance.now()-start;
      reader.check();
      token=output[0];
      assert.equal(successor.position,pos);
      const words=samples.reduce((n,s)=>n+s.words,0);
      const stage=model.config.text_config.num_hidden_layers+1;
      const scores=samples.find(s=>s.stage===stage&&s.label==='logits');
      assert.equal(scores.words,model.config.text_config.vocab_size);
      steps.push({input,token,predecessor:previous?.key??null,successor:successor.key,
        observations:samples.length,words,trace:identity(samples),scores:scores.digest});
      const before=dot.stats();
      const replay=run(Uint32Array.of(input),previous);
      assert.equal(replay.successor,successor);
      assert.deepEqual(replay.output,output);
      assert.deepEqual(dot.stats(),before);
      lifetime.push({ms,...before,...reader.stats(),hits:run.stats().hits});
      console.error('verified position',pos,'token',token,'words',words,'ms',ms);
      if(previous)run.release(previous);
      previous=successor;
    }
    run.release(previous);
    const {payloads}=run.stats();
    assert.equal(payloads.live+payloads.nodes,0);
    assert.equal(pending.size,0);
    reader.close();
    assert.equal(dot.stats().poolLiveBytes,0);
    assert.throws(()=>run(Uint32Array.of(token),previous),/Inactive/);
    const reference=identity(['tools/muse-reference.cpp','tools/attention-reference.hpp']
      .map(path=>kappa(readFileSync(path))));
    const result={source:identity(model),logits:logits.binding,binding:greedy.binding,
      requirements:identity(greedy.requirements),reference,wasm:kappa(module),tokens,steps};
    writeFileSync(join(dir,'residency.json'),JSON.stringify({comparison:identity(result),
      scope:'After source authentication. Per-position times include observation and comparison. Physical counters are cumulative.',
      steps:lifetime},null,2)+'\n');
    return result;
  }finally{reader.close();}
}

if(import.meta.main){
  const [source,folder,oracle]=process.argv.slice(2);
  assert.deepEqual(importMuse(archive).report,architecture);
  // A BOS plus two successive greedy continuations tests both creation
  // and continued consumption of populated KV state. No runtime stop rule.
  const tokens=[archive.config.text_config.bos_token_id];
  console.log(JSON.stringify(compare(archive,folder,source,oracle,tokens,tokens.length+2),null,2));
}
