// Differential against the immediately preceding physical adapter. The
// exact same generated numerical body is used on both sides.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {traversal,schedule} from '../system/traversal.mjs';
const read=f=>readFileSync(f,'utf8');
const {kappa}=await import(resolve(process.env.HARNESS||'../..','node_modules/prism-code/src/blake3.mjs'));
const model=JSON.parse(read('system/decoder.json')).admission.prismModel.facets.desiredState.execution;
const spec=model.contractions;
const {evidence,adapter,prior:original,current:revised}=model.equivalence.substitutions.execution;
const dirs=readdirSync('checks').map(d=>'checks/'+d+'/').filter(p=>
  existsSync(p+'continuation.json')&&kappa(readFileSync(p+'continuation.json'))===evidence);
assert.equal(dirs.length,1);
const predecessor=dirs[0]+adapter.split('/').at(-1);
assert.equal(kappa(readFileSync(predecessor)),original);
assert.equal(kappa(readFileSync(adapter)),revised);
const widths=schedule(spec).packed.map(p=>p.width);
widths.push(Math.max(...widths)+1);
const tmp=mkdtempSync(join(tmpdir(),'execution-'));
try {
  function trial(adapter){
    const file=join(tmp,'test.rs'),exe=join(tmp,'test');
    const host=read('tests/row-delivery.rs').split('#[test]')[0]
      .replace('../src/team.rs',resolve('src/team.rs'))
      .replace('../src/projection.rs',resolve(adapter));
    const fixture=[read('tests/observation.rs'),traversal(spec),host,read('tests/execution-allocation.rs')];
    writeFileSync(file,'#![allow(dead_code,unused_imports)]\n'+fixture.join('\n'));
    execFileSync('rustc',['--edition=2021','-O','-Coverflow-checks=yes',file,'-o',exe],{stdio:'inherit'});
    return execFileSync(exe,widths.map(String),{encoding:'utf8'}).trim().split('\n').map(line=>{
      const [users,rows,allocations,peak,retained]=line.split(' ').map(Number);
      return {users,rows,allocations,peak,retained};
    });
  }
  const prior=trial(predecessor),current=trial(adapter);
  assert.deepEqual(current.map(x=>x.users),widths);
  for(const [i,row] of current.entries()){
    const old=prior[i];
    for(const k of ['users','rows','retained'])assert.equal(row[k],old[k]);
    assert(row.allocations<old.allocations&&row.peak<old.peak,'no physical saving');
  }
  console.log(JSON.stringify({prior,current},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}
