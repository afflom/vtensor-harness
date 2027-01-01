import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {frontier,paired,resolve} from '../tools/pareto/frontier.mjs';
import {bind,lower} from '../tools/pareto/lower.mjs';
import {lower as historical} from '../tools/acquired/lower.mjs';
import {admitted} from '../tools/prices/demand.mjs';
import tiles from '../prism/acquired/tiles.json' with {type:'json'};

test('retirement needs strict dominance, no new storage dependency and no useful execution',()=>{
  const plan={programs:['a','b','c'],incumbent:'a'};
  const needs={a:[],b:['span'],c:[]};
  const samples=[[3,4,1],[2,3,1]];
  const uses={a:0,b:0,c:0};
  const trial=(costs=samples,requirements=needs,demand=uses)=>frontier(plan,costs,requirements,demand);
  assert.deepEqual(trial(),{active:['a','c'],dominated:{b:['a','c']},dependencies:[]});
  for(const r of [trial([[3,1,1],[2,3,1]]),trial([[3,1,2],[2,3,1]]),
    trial(samples,{a:['extra'],b:['span'],c:['extra']}),trial(samples,needs,{...uses,b:1})]){
    assert.deepEqual(r.active,plan.programs);
    assert(r.dependencies.includes('span'));
  }
  assert.throws(()=>trial([]));
  assert.throws(()=>trial([[3,Infinity,1]]));
  assert.throws(()=>trial([[1,2]]));
  assert.throws(()=>trial(samples,needs,{a:0,c:0}));
});
test('operand coordinates and evidence are bound to the admitted provider',()=>{
  const {frontier:f}=resolve();
  const shapes=tiles.observations.map(({times,digest,...shape})=>shape);
  assert.throws(()=>paired(tiles,'unknown',shapes));
  assert.throws(()=>paired(tiles,f.module,shapes.slice(1)));
  assert.throws(()=>paired(tiles,f.module,shapes.toReversed()));
  const {proof,code}=lower();
  assert.deepEqual(proof.plan.frontier,f);
  assert(!code.includes('lookup'));
  assert.equal(f.grantBytes,0);
  assert(code.includes('agree();'));
  assert(historical().code.includes('lookup'));
  assert.throws(()=>lower(admitted().replace('agree();','')));
});
test('projected claimant publishes once, peers reprice and disagreement blocks publication',()=>{
  const dir=mkdtempSync(join(tmpdir(),'frontier-'));
  try{
    const source=readFileSync('tools/prices/check.cpp','utf8');
    const start=source.indexOf('    tile(12);');
    const end=source.indexOf('    mismatch=true;',start);
    assert(start>0&&end>start);
    const probe=(source.slice(0,start)+`
    tile(12);
    directTime=20;
    tile(13);tile(14);
    assert(prism_quote_observation(metric_direct)==2);
    assert(prism_quote_observation(metric_compact)==1);
    std::async(std::launch::async,[]{tile(42);}).get();
    assert(prism_quote_observation(metric_direct)==3);
    assert(prism_quote_observation(metric_bindings)==3);
`+source.slice(end)).replace('original,op,','original,')
      .replaceAll(/now\+=[34]; row\(w,x,count,out,pitch\);/g,'alternate(0,0,w,x,0,count,out,pitch);')
      .replace('metric_publishes)==2','metric_publishes)==1');
    writeFileSync(join(dir,'prices.inc'),lower().code);
    writeFileSync(join(dir,'check.cpp'),probe);
    execFileSync('g++',['-std=c++17','-pthread','check.cpp','-o','check'],{cwd:dir});
    execFileSync('./check',[],{cwd:dir});
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('project both sides of the row interface and refuse an extra dictionary user',()=>{
  const patch=readFileSync('pages/route.patch','utf8');
  const additions=patch.split('\n').filter(l=>l.startsWith('+')).map(l=>l.slice(1)).join('\n');
  const c=additions.slice(0,additions.indexOf('static std::vector<uint64_t> prism_terms'));
  const cpp=additions.slice(additions.indexOf('static std::vector<uint64_t> prism_terms'),
    additions.indexOf('// Measure the complete current tile'))+admitted();
  const bound=bind(cpp,c);
  assert(!bound.c.includes('prism_lookup'));
  assert(bound.c.includes('prism_quoted_tile(type, prism_rows[type],\n'));
  assert(bound.cpp.includes('if constexpr (0 != 0)'));
  assert.throws(()=>bind(cpp,c.replace('type==GGML_TYPE_IQ3_S ?', 'observe() && type==GGML_TYPE_IQ3_S ?')));
  assert.throws(()=>bind(cpp,c+'\nother(prism_lookup_s);'));
  assert.throws(()=>bind(cpp,c.replace('prism_row *, prism_row *','prism_row *, void *')));
  assert.throws(()=>bind(cpp.replace('resize','assign'),c));
});
