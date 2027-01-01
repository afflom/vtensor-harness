import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {admitted,witnesses} from '../tools/prices/demand.mjs';
import {lower,bind} from '../tools/prices/lower.mjs';

test('only numerical observations are shared, with independent ordered rank admission',()=>{
  const {programs,incumbent,manifest,rank}=witnesses();
  assert.deepEqual(programs,['direct','lookup','compact']);
  assert.equal(incumbent,programs[0]);
  assert.deepEqual(manifest.outputs,manifest.steps.map(x=>x.results[0]).concat(manifest.steps.toReversed().map(x=>x.results[0])));
  assert.deepEqual(rank,['true','false']);
  const {code}=lower();
  for(const program of programs)assert.equal(code.split('=measure('+program+',').length,2);
  assert(code.indexOf('measure_rank(true)')<code.indexOf('measure_rank(false)'));
  assert(code.indexOf('shared.admitted.store')>code.indexOf('measure_rank(false)'));
});

test('unresolved or changed binding cannot publish a calibrated implementation',()=>{
  const text=admitted();
  for(const changed of [text+text,text.replace('row_bytes,rows','rows,row_bytes'),text.replace('agree();',''),
    text.replace('measure_rank(false)','measure_rank(true)'),text.replace('apply(op,buf)','apply(op,out)')]){
    assert.throws(()=>bind(changed));
    assert.throws(()=>lower(changed));
  }
});

test('a slow claimant leaves independent work runnable and a mismatch cannot publish',()=>{
  const dir=mkdtempSync(join(tmpdir(),'browser-prices-'));
  try{
    writeFileSync(join(dir,'prices.inc'),lower().code);
    const exe=join(dir,'check');
    execFileSync('g++',['-std=c++17','-pthread','-I'+dir,'tools/prices/check.cpp','-o',exe]);
    execFileSync(exe);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('shared verification counts unique observers and keeps useful tiles out of the proof overhead',async()=>{
  const {account}=await import('../tools/prices/observe.mjs');
  const counts={bindings:6,publishes:2,pending:8,direct:11,lookup:3,compact:7,admissionMicros:90};
  const result=account(counts);
  assert.equal(result.tiles,31);
  assert.equal(result.previousExtras,42);
  assert.equal(result.observedExtras,8);
  for(const change of [{publishes:7},{direct:-1},{pending:0.5},{unknown:1}])
    assert.throws(()=>account({...counts,...change}));
});
