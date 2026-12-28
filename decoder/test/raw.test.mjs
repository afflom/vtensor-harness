import test from 'node:test';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {alphabet,segments,partition} from '../src/prism/segmentation.mjs';
import {lexicon} from '../src/prism/lexicon.mjs';
import {completion} from '../src/prism/completion.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {line} from '../tools/complete.mjs';
import dictionary from '../prism/lexicon.json' with {type:'json'};
import historical from '../prism/planes-binding.json' with {type:'json'};
import previous from '../prism/planes-runtime.json' with {type:'json'};
import {runtime} from '../src/prism/decoder-admission.mjs';
import binding from '../prism/text-binding.json' with {type:'json'};
import proof from '../prism/readouts.json' with {type:'json'};

const bytes=value=>Buffer.from(value);
const join=(...xs)=>Buffer.concat(xs);
function u32(n){const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;}
const size=n=>join(u32(n),u32(0));
const word=s=>join(size(Buffer.byteLength(s)),bytes(s));
function fixture({pre='qwen4',rules=['a b','b c','ab c','a a'],type=1}={}){
  const kvs=[];
  const write=(name,tag,value)=>{
    const key='tokenizer.ggml.'+name;
    kvs.push({key,raw:join(word(key),u32(tag),value)});
  };
  const array=(name,tag,values)=>write(name,9,join(u32(tag),size(values.length),...values));
  const words=[...alphabet,'ab','bc','abc','aa','cba','<end>'];
  const eos=words.length-1;
  write('model',8,word('gpt2'));
  write('pre',8,word(pre));
  for(const key of ['add_bos_token','add_eos_token','clean_spaces'])write(key,7,bytes([0]));
  write('eos_token_id',4,u32(eos));
  array('tokens',8,words.map(word));
  array('token_type',5,words.map((_,i)=>u32(i===eos?3:i?1:type)));
  array('merges',8,rules.map(word));
  return {kvs,eos};
}
function vocab(options){
  const h=fixture(options);
  return lexicon(h,[h.eos]);
}
test('pinned scalar partitions include marks, contractions and complete newline runs',()=>{
  assert.deepEqual([...segments("I'LL  naïve\u0301\n\t3😁!\r\n中文")],
    ['I',"'LL",' ',' naïve\u0301','\n','\t','3','😁!\r\n','中文']);
  assert.throws(()=>[...segments('\ud800')]);
  assert.deepEqual([...segments('')],[]);
  assert.equal(partition,dictionary.partition);
});
test('ranked rewrites discard stale overlaps and prefer exact ordinary pieces',()=>{
  const v=vocab(),first=[...alphabet].length;
  assert.deepEqual([...v.encode('abcabc')],[first+2,first+2]);
  assert.deepEqual([...v.encode('aaa')],[first+3,97]);
  assert.deepEqual([...v.encode('cba')],[first+4]);
  const reordered=vocab({rules:['b c','a b','ab c','a a']});
  assert.notEqual(v.binding,reordered.binding);
  assert.deepEqual([...reordered.encode('abcabc')],[97,first+1,97,first+1]);
  assert.deepEqual([...reordered.encode('abc')],[first+2]);
});
test('literal control syntax, embedded NUL and all bytes remain data',()=>{
  const v=vocab(),s='<end>\0👋\ufeff';
  const ids=[...v.encode(s)];
  assert.ok(ids.every(id=>!v.piece(id).stop));
  assert.deepEqual(join(...ids.map(id=>v.piece(id).bytes)),bytes(s));
  for(let i=0;i<[...alphabet].length;i++){
    v.piece(i).bytes.fill(0);
    assert.deepEqual([...v.piece(i).bytes],[i]);
  }
  assert.equal(v.piece(v.count-1).stop,true);
  assert.throws(()=>v.piece(v.count));
});
test('missing byte, unsupported profile, impossible edge and wrong terminator fail admission',()=>{
  for(const options of [{type:3},{pre:'other'},{rules:['b a']},{rules:['a b','a b']}])
    assert.throws(()=>vocab(options),/lexical/);
  assert.throws(()=>lexicon(fixture(),[0]),/lexical/);
});
function mock(t,tokens){
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  const vocabulary=vocab(),lifetime=new AbortController(),seen=[];
  let closed=0,steps=0,restored=0,retained;
  const host={subject:'fixture',start:signal=>{
    let position=-1;
    function advance([id]){seen.push(id);return {position:++position,key:'edge'+position};}
    return {signal,advance,close:()=>closed++,stats:()=>({products:seen.length,bytes:0,poolLiveBytes:0,poolPeakBytes:0}),
      prefill(xs){let last;for(const x of xs)last=advance(x);return last;},
      token:()=>({position,key:'decision'+position,token:tokens[steps++]}),
      retain(store){retained=store.scope;return {pin:{position},costs:{writtenBytes:1}};},
      restore(pin,store){
        assert.equal(store.scope,retained);
        restored++;
        position=pin.position;
        return {key:'edge'+position,position,costs:{readBytes:1}};
      }};
  }};
  const provider=completion(host,vocabulary,sdk);
  return {sdk,lifetime,seen,counts:()=>({closed,steps,restored}),
    run:(text,options)=>provider.generate(text,{signal:lifetime.signal,stop:()=>false,...options})};
}
test('split UTF-8 is streamed in causal order, with no terminal feedback or raw text in traces',async t=>{
  const ids=[...bytes('🧰')],m=mock(t,[...ids,fixture().eos]);
  const rows=[...m.run('private')];
  assert.equal(rows.map(s=>s.text).join(''),'🧰');
  assert.equal(rows.at(-1).terminal,true);
  assert.deepEqual(m.seen,[...bytes('private'),...ids]);
  assert.equal(m.counts().closed,1);
  const {spans}=await m.sdk.snapshot();
  assert.equal(spans.length,rows.length);
  assert.ok(!JSON.stringify(spans).includes('private'));
});
test('cancellation, early return, invalid UTF-8 and invalid settlement release the cursor',t=>{
  const m=mock(t,[97,98,255,99]);
  const g=m.run('z');
  g.next();g.return();
  assert.throws(()=>[...m.run('z',{stop:()=>1})],/predicate/);
  assert.throws(()=>[...m.run('z')],/encoded data/);
  const h=m.run('z');
  h.next();m.lifetime.abort();
  assert.throws(()=>h.next(),/abort/i);
  assert.deepEqual(m.counts(),{closed:4,steps:4,restored:0});
});
test('retokenized boundary and forged prefix cannot authorize a different past',t=>{
  const m=mock(t,[10,10,10]),store={scope:'private'};
  let resume;
  const retain={store,commit:r=>{resume={store,...r};}};
  assert.equal([...m.run('a',{retain,stop:line})][0].text,'\n');
  assert.throws(()=>[...m.run('ab',{resume,stop:line})],/Changed checkpoint/);
  assert.throws(()=>[...m.run('a',{resume:{...resume,prefix:'changed'},stop:line})],/Changed checkpoint/);
  assert.throws(()=>[...m.run('a',{resume:{...resume,pin:{position:1}},stop:line})],/Incomplete/);
  assert.equal(m.counts().restored,0);
  assert.equal([...m.run('a',{resume,stop:line})][0].position,0);
  assert.equal([...m.run('a\nz',{resume,stop:line})][0].position,2);
  assert.deepEqual(m.seen,[97,10,122]);
  assert.equal(m.counts().restored,2);
});
test('lexical and numerical comparison evidence bind the checked reader and reference',()=>{
  assert.equal(kappa(readFileSync('src/prism/gguf.mjs')),dictionary.reader);
  assert.equal(kappa(readFileSync('tools/lexicon-reference.cpp')),dictionary.reference);
  assert.equal(historical.receipt,identity({lexical:identity(dictionary),numerical:identity(proof.qwen.resolve)}));
  const ranksProof=identity(JSON.parse(readFileSync('prism/rank-projection.json')));
  assert.equal(binding.ranksProof,ranksProof);
  assert.equal(binding.wasm,kappa(readFileSync('dist/ranked-graph.wasm')));
  assert.equal(binding.receipt,identity({provider:binding.provider,lexical:identity(dictionary),numerical:identity(proof.qwen.resolve),ranksProof}));
  assert.deepEqual(binding.bindings,proof.qwen.resolve.bindings);
});

test('independent raw completion and restart reproduce the entire native vocabulary trajectory',async()=>{
  const load=name=>JSON.parse(readFileSync(name+'.json'));
  const saved=load('prism/raw');
  const rebuilt=await build({entryPoints:['src/prism/text-provider.mjs'],platform:'browser',
    bundle:true,format:'esm',metafile:true,preserveSymlinks:true,write:false});
  assert.equal(rebuilt.outputFiles.length,1);
  assert.ok(Object.values(rebuilt.metafile.outputs).every(o=>!o.imports.length));
  const linked=load('prism/linked-text');
  assert.equal(kappa(rebuilt.outputFiles[0].contents),linked.portable.bundle);
  assert.equal(linked.resume.bundle,linked.portable.bundle);
  assert.deepEqual(linked.resume.grant,saved.node.checkpoint);
  const t=linked.resume.requests[0].steps[0].telemetry;
  assert.equal(t['prism.completion.restore_products'],0);
  assert.equal(t['prism.completion.restore_reader_bytes'],0);
  assert.equal(t['prism.completion.restore_bytes'],saved.node.checkpoint.written);
  for(const name of ['node','portable','resume']){
    const run=linked[name],original=name==='resume'?saved.resume.requests[0]:saved.node.requests[1];
    assert.equal(run.released,0);
    assert.equal(run.runtime,runtime);
    assert.equal(run.provider,binding.provider);
    assert.equal(run.receipt,binding.receipt);
    for(const key of ['lexicon','binding','reference'])assert.equal(run[key],saved.node[key]);
    assert.equal(run.requests.length,1);
    assert.deepEqual(run.requests[0].ids,original.ids);
    assert.equal(run.requests[0].text,original.text);
    const numerical=r=>r.steps.map(({micros,telemetry,...s})=>s);
    assert.deepEqual(numerical(run.requests[0]),numerical(original));
    let live=0;
    for(const {telemetry:t} of run.requests[0].steps){
      const get=name=>t['prism.completion.rank_'+name];
      for(const key of ['direct','probes','published','reads','declined','direct_micros','publication_micros',
        'read_micros','placement_micros','growth_micros','growth_declined','margin_declined','expansions','claimed_bytes','released_bytes',
        'source_released_bytes','startup_micros','sustained_micros','verification_micros','reprobes',
        'calibration_micros','delayed','opportunity_micros','inherited_reads','inherited_bytes'])assert.ok(Number.isFinite(get(key))&&get(key)>=0,key);
      assert.ok(get('growth_declined')<=get('declined'));
      live+=get('claimed_bytes')-get('released_bytes');
      assert.ok(live>=0&&live<=t['prism.completion.pool_live_bytes']);
      assert.ok(get('direct')+get('published')+get('reads')>0);
    }
  }
  const rows=process.argv[2]?Object.fromEntries(Object.keys(saved).map(k=>[k,load(process.argv[2]+'/'+k)])):saved;
  assert.equal(saved.node.lexicon,identity(dictionary));
  assert.equal(saved.node.receipt,historical.receipt);
  assert.equal(saved.node.provider,historical.provider);
  assert.equal(saved.node.runtime,identity(previous));
  assert.equal(saved.node.reference,kappa(readFileSync('tools/verification-reference.cpp')));
  for(const [name,run] of Object.entries(rows)){
    const expected=rows===saved?saved[name]:linked[name==='fresh'?'portable':name];
    assert.equal(run.bundle,expected.bundle);
    for(const key of ['runtime','reference','binding','receipt','provider','lexicon'])
      assert.equal(expected[key],run[key]);
    for(const [i,request] of run.requests.entries()){
      assert.deepEqual(request.steps.map(s=>s.scores),saved[name].requests[i].steps.map(s=>s.scores));
    }
  }
  {
    const {node,portable,resume,fresh}=rows;
    const lex=dictionary;
    function semantic({prompt,ids,text,steps}){
      return {prompt,ids,text,steps:steps.map(({micros,telemetry,...s})=>s)};
    }
    for(const run of [node,portable,resume,fresh]){
      assert.equal(run.released,0);
      for(const key of ['binding','lexicon','runtime','provider','receipt','reference'])
        assert.equal(run[key],node[key]);
      for(const {ids,steps,text,counters} of run.requests){
        assert.equal(steps.map(step=>step.text).join(''),text);
        assert.equal(steps.reduce((n,s)=>n+s.telemetry['prism.completion.products'],0),counters.products);
        assert.ok(counters.peak+run.opening.reserved<=run.opening.capacity);
        assert.ok(counters.visible>0&&counters.visible<=counters.micros);
        for(const [i,s] of steps.entries()){
          assert.equal(s.words,lex.count);
          assert.equal(s.position,ids.length-1+i);
          assert.equal(s.finish,i===steps.length-1);
          assert.equal(s.telemetry['prism.completion.binding'],node.binding);
          assert.equal(s.telemetry['vtensor.outcome'],'ok');
          assert.match(s.scores,/^blake3:[a-f0-9]{64}$/);
        }
      }
    }
    assert.equal(portable.bundle,resume.bundle);
    assert.equal(portable.bundle,fresh.bundle);
    assert.deepEqual(resume.grant,node.checkpoint);
    assert.deepEqual(portable.requests.map(semantic),node.requests.slice(0,-1).map(semantic));
    assert.deepEqual(fresh.requests.map(semantic),[semantic(node.requests.at(-1))]);
    assert.deepEqual(resume.requests.map(semantic),fresh.requests.map(semantic));
    const before=node.requests.at(-2),after=resume.requests[0];
    const last=before.steps.at(-1);
    assert.equal(last.hidden,resume.grant.pin.key);
    assert.equal(last.position,resume.grant.pin.position);
    assert.ok(after.prompt.startsWith(before.prompt+before.text));
    const prefix=[...before.ids,...before.steps.slice(0,-1).map(s=>s.token)];
    assert.deepEqual(after.ids.slice(0,prefix.length),prefix);
    const t=after.steps[0].telemetry;
    assert.equal(t['prism.completion.restored_positions'],prefix.length);
    assert.equal(t['prism.completion.restore_bytes'],node.checkpoint.written);
    assert.equal(t['prism.completion.restore_products'],0);
    assert.equal(t['prism.completion.restore_reader_bytes'],0);
    assert.equal(t['prism.completion.positions'],after.ids.length-prefix.length);
    assert.ok(after.counters.products<fresh.requests[0].counters.products);
  }
});
