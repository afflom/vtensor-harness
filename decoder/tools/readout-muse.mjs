// Compare the complete contiguous prefix present in the supplied shards.
// Reconnecting its residual to the real output head defines a distinct
// experiment. It never acquires the full decoder's binding or authority.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {readouts} from '../src/prism/readouts.mjs';
import {museSchedule,museOperands} from '../src/prism/text.mjs';
import {directory} from './checkpoint-directory.mjs';
import {fixture} from './muse-trajectory.mjs';
import {openExtents} from './extent-reader.mjs';
import {importMuse} from './import-muse.mjs';
import archive from '../prism/muse/headers.json' with {type:'json'};
import control from '../prism/muse/comparison.json' with {type:'json'};
import planes from '../prism/planes-layers.json' with {type:'json'};

const [source,work,mode,oracle,...names]=process.argv.slice(2);
assert.ok(['save','resume','live'].includes(mode));
const files=archive.files.filter(f=>names.includes(f.name));
assert.equal(files.length,names.length);
const present=new Set(files.map(f=>f.sha256));
const all=museOperands(archive.files);
const layer=i=>all.filter(w=>w.name.startsWith('model.language_model.layers.'+i+'.'));
const t=archive.config.text_config;
let depth=0;
while(depth<t.num_hidden_layers&&layer(depth).length&&layer(depth).every(w=>present.has(w.source)))depth++;
assert.ok(depth>0);
const text_config={...t,num_hidden_layers:depth,layer_types:t.layer_types.slice(0,depth),
  layer_rope_theta:t.layer_rope_theta.slice(0,depth)};
const model={files,config:{text_config}};
const operands=all.filter(w=>{
  const index=/^model\.language_model\.layers\.(\d+)\./.exec(w.name);
  return index?Number(index[1])<depth:w.name.startsWith('model.language_model.')||w.name==='lm_head.weight';
});
assert.ok(operands.every(w=>present.has(w.source)));
const reader=openExtents(files,source);
try{
  const full=importMuse(archive).bindText(reader.read);
  assert.equal(full.greedy.binding,control.binding);
  const sequence=museSchedule(text_config,operands)(reader.read);
  const {hidden,scores,selection,boundary}=sequence.partition;
  assert.equal(scores.binding,full.partition.scores.binding);
  assert.equal(selection.binding,full.partition.selection.binding);
  for(const [i,item] of sequence.instances.slice(0,boundary).entries())
    assert.equal(item.stage.binding,full.instances[i].stage.binding);
  const positions=control.steps.length;
  const reference=identity(['tools/muse-reference.cpp','tools/attention-reference.hpp'].map(p=>kappa(readFileSync(p))));
  assert.equal(reference,control.reference);
  if(mode!=='resume'){
    const stdio=fixture(work,model,reader,control.tokens,positions);
    execFileSync(resolve(oracle),[],{cwd:work,stdio});
    reader.check();
  }
  const module=readFileSync('dist/compiled-graph.wasm');
  assert.equal(kappa(module),planes.guest);
  const family=readouts(sequence,[reader]);
  const capacity=process.availableMemory(),provider=family.describe(module);
  const scope=identity({reference,source:identity(archive),relation:family.relation});
  const host=family.calibrate({module,capacity},request=>{
    assert.equal(request.provider,provider);
    assert.equal(request.scope,'comparison');
    return {...request,signal:reader.signal,receipt:identity({scope,request})};
  },reader.signal);
  const saved=mode==='resume'?JSON.parse(readFileSync(join(work,'save.json'))):null;
  const store=directory(work,{signal:reader.signal,capacity,scope,authorize:r=>{
    if(r.scope!==scope||r.verified)return false;
    if(!saved)return r.action==='retain';
    const pin=r.binding===hidden.binding?saved.history:r.binding===scores.binding?saved.score:null;
    return pin?.address===r.subject&&['restore','consume'].includes(r.action);
  }});
  let position=0,samples=[];
  function verify(label,x,stage){
    const ref=readFileSync(join(work,'reference',[position,stage,label].join('.')));
    const data=Buffer.from(x.buffer,x.byteOffset,x.byteLength);
    assert.ok(data.equals(ref),[position,stage,label].join('.'));
    samples.push({label,stage,words:x.length,digest:kappa(data)});
  }
  const cursor=host.start(reader.signal,verify);
  const events=[];
  let history,score,restore,decision;
  for(;position<positions;position++){
    samples=[];
    const before=reader.stats(),start=performance.now(),previous=cursor.stats().products;
    const resumed=saved&&position===saved.history.position;
    const input=position<control.tokens.length?control.tokens[position]:decision.token;
    let current;
    if(resumed){
      current=cursor.restore(saved.history,store);
      const row=cursor.restoreScores(saved.score,store);
      restore={history:current.costs.readBytes,scores:row.costs.readBytes,
        micros:Math.ceil((performance.now()-start)*1000),products:cursor.stats().products-previous,
        weights:reader.stats().transportBytes-before.transportBytes};
      assert.equal(restore.products+restore.weights,0);
    }else current=cursor.advance(Uint32Array.of(input));
    const output=cursor.scores();
    verify('logits',output,boundary);
    const after=cursor.stats().products;
    decision=cursor.token();
    verify('token',Uint32Array.of(decision.token),boundary+1);
    assert.equal(cursor.stats().products,after);
    const event={input,decision,hidden:current.key,observations:samples.length,
      words:samples.reduce((n,s)=>n+s.words,0),trace:identity(samples),
      scores:samples.at(-2).digest,products:after-previous,weights:reader.stats().transportBytes-before.transportBytes,
      micros:Math.ceil((performance.now()-start)*1000)};
    if(!resumed)for(let stage=1;stage<boundary;stage++)for(const label of ['state.key','state.value'])
      assert.ok(samples.some(x=>x.stage===stage&&x.label===label));
    if(saved)for(const key of resumed?['decision','hidden','scores']:['decision','hidden','trace','scores'])
      assert.deepEqual(event[key],saved.events[position][key]);
    events.push(event);
    console.error(mode,position,event.observations,event.products,event.weights,event.micros);
    if(mode==='live'){
      // Drop the last score array, keeping just the authorized decision
      // and causal state. A second consumer must not re-project it.
      const clients=host.stats().clients;
      cursor.settle();
      assert.equal(host.stats().clients,clients-1);
      const start=performance.now(),stats=cursor.stats(),source=reader.stats();
      const reused=cursor.token();
      event.reuse={micros:Math.ceil((performance.now()-start)*1000),
        products:cursor.stats().products-stats.products,
        weights:reader.stats().transportBytes-source.transportBytes,clients:host.stats().clients};
      assert.equal(reused,decision);
      assert.equal(event.reuse.clients,1);
      assert.equal(event.reuse.products+event.reuse.weights,0);
    }
    if(mode==='save'&&position===control.tokens.length-1){
      history=cursor.retain(store).pin;
      score=cursor.retainScores(store).pin;
    }
  }
  cursor.close();
  host.close();
  const released=host.stats().rows.poolLiveBytes;
  assert.equal(released+host.stats().clients,0);
  const report={reference,provider,scope,depth,positions,operands:operands.length,
    model:sequence.greedy.binding,full:full.greedy.binding,head:scores.binding,
    relation:family.relation,history,score,restore,events,released};
  writeFileSync(join(work,mode+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
}finally{reader.close();}
