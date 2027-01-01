import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {admitted} from '../tools/prices/demand.mjs';
import {lower,bind} from '../tools/acquired/lower.mjs';

test('a published geometry owns shared price evidence and private observations',()=>{
  const {code,proof:{demand,plan}}=lower();
  const {ports,steps,roots}=demand.manifest;
  assert.deepEqual(ports.map(p=>p.axes),[[0,1],[0,1,2],[0,1,2]]);
  assert.deepEqual(steps.at(-1).bound,[1]);
  assert.deepEqual(roots[0].write,[0,2]);
  for(const p of plan.programs)assert.equal(code.split('=measure('+p+',').length,2);
  assert(code.indexOf('measure_rank(false)')<code.indexOf('shared.admitted.store'));
  assert(code.indexOf('shared.admitted.load')<code.indexOf('size_t best='));
  assert.equal(code.split('apply(programs[best],out)').length,2);
  assert.throws(()=>bind(admitted().replace('agree();','')));
  assert.throws(()=>bind(admitted()+admitted()));
  assert.throws(()=>lower(admitted().replace('row_bytes,rows','rows,row_bytes')));
});

test('peers acquire verified prices without compulsory exploration and reprice their own useful work',()=>{
  const dir=mkdtempSync(join(tmpdir(),'borrow-'));
  try{
    const source=readFileSync('tools/prices/check.cpp','utf8');
    const start=source.indexOf('    tile(12);');
    const end=source.indexOf('    tile(9,',start);
    assert(start>0&&end>start);
    const test=source.slice(0,start)+`
    // The owner's observations of two real rows are shared across threads.
    assert(prism_quote_observation(metric_directAdmissionUs)==2000);
    assert(prism_quote_observation(metric_lookupAdmissionUs)==4000);
    assert(prism_quote_observation(metric_compactAdmissionUs)==6000);
    tile(12);tile(13);tile(14);tile(15);
    assert(prism_quote_observation(metric_direct)==4);
    assert(prism_quote_observation(metric_lookup)==0);
    assert(prism_quote_observation(metric_compact)==0);
    assert(prism_quote_observation(metric_directStarts)==1);
    // After observed contention a previously more costly option can win.
    directTime=20;
    tile(16);tile(17);
    assert(prism_quote_observation(metric_direct)==5);
    assert(prism_quote_observation(metric_lookup)==1);
    assert(prism_quote_observation(metric_lookupStarts)==1);
    // A new worker borrows the publication, not another worker's mean.
    std::async(std::launch::async,[]{tile(42);}).get();
    assert(prism_quote_observation(metric_direct)==6);
    assert(prism_quote_observation(metric_directStarts)==2);
    assert(prism_quote_observation(metric_publishes)==1);
    assert(prism_quote_observation(metric_bindings)==3);
`+source.slice(end);
    writeFileSync(join(dir,'prices.inc'),lower().code);
    writeFileSync(join(dir,'check.cpp'),test);
    const exe=join(dir,'check');
    execFileSync('g++',['-std=c++17','-pthread',join(dir,'check.cpp'),'-o',exe]);
    execFileSync(exe);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
