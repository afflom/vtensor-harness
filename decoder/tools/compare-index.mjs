// Execute the same numerical guest and fixture under both checkpoint
// proof representations. Time each isolated process including startup,
// admission, native score comparisons, result recording and close.
import {closeSync,mkdtempSync,openSync,readFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const [build,fixture,parent]=process.argv.slice(2).map(p=>resolve(p));
const implementations={aggregate:parent,indexed:process.cwd()};
const sequence=Object.keys(implementations);
const folder=mkdtempSync(join(tmpdir(),'prism-fixed-'));
try{
  const trials=[];
  let expected;
  for(const variant of [...sequence,...sequence.toReversed()]){
    const cwd=implementations[variant];
    const path=join(folder,String(trials.length));
    const fd=openSync(path,'wx',0o600);
    const begin=performance.now();
    try{
      execFileSync(process.execPath,['tools/inference-trial.mjs',build,fixture],
        {cwd,stdio:['ignore',fd,'inherit']});
    }finally{closeSync(fd);}
    const elapsedMs=performance.now()-begin;
    const {runtime,binding,provider,reference,checkpoint,admissionMs,samples,released}=JSON.parse(readFileSync(path));
    assert.equal(released,0);
    assert.equal(samples.length,1);
    const [{prompt,usage,boundaries}]=samples;
    const comparable={runtime,binding,provider,reference,prompt,
      outcomes:boundaries.map(({position,successor,token,words,scores,products,hits,bytes})=>
        ({position,successor,token,words,scores,products,hits,bytes}))};
    expected??=comparable;
    assert.deepEqual(comparable,expected);
    assert.equal(!!checkpoint.indexBytes,variant==='indexed');
    const sources=Object.fromEntries(['src/prism/checkpoint.mjs','tools/import-trunk.mjs',
      'tools/inference-trial.mjs'].map(p=>[p,kappa(readFileSync(join(cwd,p)))]));
    trials.push({variant,sources,elapsedMs,admissionMs,usage,checkpoint,
      executionMs:boundaries.map(b=>b.ms)});
    console.error(variant,elapsedMs);
  }
  console.log(JSON.stringify({...expected,trials},null,2));
}finally{rmSync(folder,{recursive:true,force:true});}
