import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {identity,missing} from '../../src/prism/intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {resolveProjection} from '../../bare-metal/context/system/projections.mjs';
import {symbol} from '../../bare-metal/context/system/relations.mjs';
import {parameterPlan,readiness} from '../../bare-metal/context/system/rows.mjs';
import decoder from '../../bare-metal/context/system/decoder.json' with {type:'json'};
import {conversations} from '../../src/prism/conversation.mjs';
import {product} from '../../src/prism/qwen.mjs';
import report from '../verification.json' with {type:'json'};
import trials from '../origin/trials.json' with {type:'json'};
import {compile} from './compile.mjs';
import {decoderReads} from './decoder.mjs';
import {bind} from './instance.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const id=identity;
const read={consumer:id('c'),port:0,operand:id('weights'),representation:id('encoded'),
  authority:id('owner'),lease:id('live'),access:'immutable',requires:[id('activation')]};

function exercise(graph,cases){
  const dir=mkdtempSync(join(tmpdir(),'prism-obligations-'));
  try{
    const run=(cmd,...args)=>execFileSync(cmd,args,{cwd:dir,stdio:'inherit'});
    const rust=(...args)=>run('rustc','--edition=2021','-Cpanic=abort',...args);
    writeFileSync(join(dir,'graph.rs'),graph.program);
    rust('--target','wasm32-unknown-unknown','--crate-type=cdylib','-O','graph.rs','-o','graph.wasm');
    rust('--target','thumbv7em-none-eabihf','--crate-type=rlib','graph.rs','-o','thumb.rlib');
    rust('--crate-type=rlib','graph.rs','-o','libgraph.rlib');
    const bytes=readFileSync(join(dir,'graph.wasm'));
    const evaluate=bind(graph,bytes,kappa(bytes));
    assert.throws(()=>bind(graph,bytes,id('wrong')));
    assert.throws(()=>bind({...graph,key:id('wrong')},bytes,kappa(bytes)));
    assert.throws(()=>evaluate([id('foreign')]));
    // Use an independent packing of the native inputs, including sign bits.
    const {facts,outputs}=graph.manifest;
    const pack=bools=>{
      const words=new Uint32Array(Math.ceil(bools.length/32));
      bools.forEach((b,i)=>{if(b)words[i>>5]+=2**(i%32);});
      return Array.from(words);
    };
    const samples=[];
    for(const [given,expected] of cases){
      assert.deepEqual(evaluate(given),expected);
      samples.push([pack(facts.map(k=>given.has(k))),pack(outputs.map(x=>expected.includes(x)))]);
    }
    writeFileSync(join(dir,'main.rs'),'fn main(){for (input,expected) in ['+
      samples.map(([a,b])=>'('+JSON.stringify(a)+','+JSON.stringify(b)+')').join(',')+
      ']{assert_eq!(graph::resolve(&input),expected);}}');
    rust('main.rs','--extern','graph=libgraph.rlib');
    run('./main');
  }finally{rmSync(dir,{recursive:true,force:true});}
}

test('distinct incidences, canonical order and physical boundaries',()=>{
  const second={...read,port:1};
  const a=compile([read,second]);
  assert.deepEqual(a,compile([second,read]));
  assert.equal(a.manifest.views.length,1);
  assert.equal(a.manifest.uses.length,2);
  for(const field of ['authority','lease','representation','operand']){
    assert.equal(compile([read,{...second,[field]:id('other')}]).manifest.views.length,2);
    assert.throws(()=>compile([{...read,[field]:undefined}]));
  }
  assert.throws(()=>compile([read,read]));
  assert.throws(()=>compile([{...read,access:'mutable'}]));
  assert.throws(()=>compile([{...read,unrecognizedGrant:true}]));
});

test('all evidence states for independent consumers of one immutable view',()=>{
  const graph=compile([read,{...read,consumer:id('other'),requires:[id('routing')]}]);
  const {uses,views:[view],facts,outputs}=graph.manifest;
  const cases=[];
  for(let mask=0;mask<2**facts.length;mask++){
    const given=new Set(facts.filter((_,i)=>mask & (1<<i)));
    const admitted=new Set(uses.filter(u=>!missing(u.dependencies,given,given).length&&given.has(u.permit)));
    const pins=uses.filter(u=>given.has(u.held));
    const published=given.has(view.verified);
    const expected=outputs.filter(({op,key})=>{
      const use=uses.find(u=>u.key===key);
      switch(op){
        case 'eligible':return admitted.has(use);
        case 'readable':return admitted.has(use)&&published;
        case 'acquire':return admitted.has(use)&&published&&!pins.includes(use);
        case 'pinned':return pins.length>0;
        case 'demanded':return admitted.size>0;
        case 'prepare':return !published&&!pins.length&&admitted.size>0;
        default:assert.fail(op);
      }
    });
    cases.push([given,expected]);
  }
  exercise(graph,cases);
});

test('admitted decoder recovers the original activation partition across every ordered use',async t=>{
  // The guest resolves the harness at import. Use this test's own checkout
  // regardless of the launch directory, including isolated worktrees.
  const previous=process.env.HARNESS;
  t.after(()=>{
    if(previous===undefined)delete process.env.HARNESS;
    else process.env.HARNESS=previous;
  });
  process.env.HARNESS=root;
  const {runtimeCompiler}=await import('../../bare-metal/context/system/contract.mjs');
  const {admit}=await runtimeCompiler(root),model=admit(decoder);
  const projection=await resolveProjection(root);
  const {plans,relations}=projection;
  const spec=model.execution.readiness;
  const needs=readiness(spec,plans,relations);
  const roles=[...needs.keys()];
  // Deliberately alias the same role across definitions in this fixture.
  // These are symbolic bindings, not a claim about a checkpoint layout.
  const graph=decoderReads(projection,model,(plan,port)=>({
    operand:id(symbol(port.role)),representation:id(spec.view),authority:model.modelKappa,
    invocation:plan.definition,lease:id('test provider')
  }));
  const {uses,views,outputs}=graph.manifest;
  assert.equal(uses.length,[...needs.values()].flat().length);
  assert.equal(views.length,roles.length);
  const actual=parameterPlan(needs,roles,[roles.map((_,i)=>i+1)],
    roles.map((_,i)=>[i*4,4,0,1,1,1,0]),new Map([[0,{unit:4,lanes:1,scalar:true,nativeFloat:true}]]));
  const active=new Set(actual.activation.map(i=>id(roles[i])));
  const cases=[];
  const dynamic=[...new Set([...needs.values()].flatMap(rows=>rows.flatMap(set=>[...set])))];
  for(let mask=0;mask<2**dynamic.length;mask++){
    const known=new Set([...spec.atActivation,...dynamic.filter((_,i)=>mask&(1<<i))]);
    const given=new Set([...uses.map(u=>u.permit),
      ...graph.coordinates.filter(c=>known.has(c.predicate)).map(c=>c.key)]);
    const ready=new Set(uses.filter(u=>!missing(u.dependencies,given,given).length));
    const demanded=new Set([...ready].map(u=>u.view));
    const expected=outputs.filter(({key,op})=>op==='eligible'?ready.has(uses.find(u=>u.key===key)):
      (op==='prepare'||op==='demanded')&&demanded.has(key));
    if(!mask)assert.deepEqual(new Set(views.filter(v=>demanded.has(v.key)).map(v=>v.operand)),active);
    cases.push([given,expected]);
  }
  exercise(graph,cases);
});

test('browser observations require both exact causal evidence and a published row',()=>{
  const disclose=conversations(product.root);
  const sample=trials.coding.find(t=>t.rows.some(r=>r.usage.cached));
  const ordered=sample.rows.toSorted((a,b)=>a.usage.prompt-b.usage.prompt);
  const prompt=[...report.coding.prompt],reads=[];
  for(const {usage,scores,providerKappa} of ordered){
    assert.equal(prompt.length,usage.prompt);
    const {owner,head,demand}=disclose({prompt});
    if(usage.cached){
      const prefix=prompt.slice(0,usage.cached);
      const operand=id({head:head.key,prompt:JSON.stringify(prefix)});
      reads.push({consumer:demand,port:0,operand,representation:id({providerKappa,fixture:'terminal row'}),
        authority:owner,lease:id({trial:sample.host,epoch:'fixture'}),access:'immutable',
        requires:[id({demand,operand})]});
    }
    prompt.push(scores[0][0]);
  }
  const graph=compile(reads);
  const {uses,views,outputs}=graph.manifest;
  assert.equal(views.length,reads.length);
  const cases=[];
  for(const u of uses){
    const v=views.find(v=>v.key===u.view);
    const permits=uses.map(row=>row.permit);
    const snapshot=(facts,ops)=>cases.push([new Set(facts),outputs.filter(o=>
      (o.key===u.key||o.key===v.key)&&ops.includes(o.op))]);
    snapshot([...permits,v.verified],[]);
    snapshot([...permits,...u.dependencies],['eligible','demanded','prepare']);
    snapshot([...permits,...u.dependencies,v.verified],['eligible','demanded','readable','acquire']);
    snapshot([u.held,v.verified,...u.dependencies],['pinned']);
    snapshot([v.verified],[]);
  }
  exercise(graph,cases);
});
