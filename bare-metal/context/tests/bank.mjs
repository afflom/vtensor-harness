import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {bankFlow} from './bank-flow.mjs';
import {bootPlan,bankSource} from '../system/bank.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
import {platformProgram} from '../system/board.mjs';

const {admit}=await runtimeCompiler(process.env.HARNESS);
const record=admit(JSON.parse(readFileSync('system/board.json')));
const x=record.execution;
const source=bankSource(x);
assert.ok(platformProgram(record).endsWith(source));
const temp=mkdtempSync(join(tmpdir(),'bank-'));
try{
  const file=join(temp,'grant.rs'),exe=join(temp,'grant');
  writeFileSync(file,'const STACK_ALIGNMENT:usize='+x.memory.alignment+';\n'+source+readFileSync('tests/bank.rs'));
  execFileSync('rustc',['--edition=2021','-C','overflow-checks=yes',file,'-o',exe],{stdio:'inherit'});
  execFileSync('python3',['-B','tests/bank.py',exe],{stdio:'inherit'});
}finally{rmSync(temp,{recursive:true,force:true})}

const invalid=[
  b=>b.order='big', b=>b.access='write', b=>b.owner='unverified',
  b=>b.fields.limit=[], b=>b.fields.configuration[0][2]='late',
  b=>b.fields.payload[0][2]='lanes', b=>b.fields.topology[0][2]='payload',
  b=>b.fields.topology.reverse(), b=>b.fields.topology[1][1]='bytes',
  b=>b.fields.length[0][0]='lanes', b=>b.fields.unbound=[],
  b=>b.reservation.domain='devices', b=>b.reservation.exclude='none',
  b=>b.reservation.remainder='empty', b=>b.reservation.unit='fixed'
];
for(const change of invalid){
  const altered=structuredClone(x);
  change(altered.bank);
  assert.throws(()=>bootPlan(altered),String(change));
}
for(const index of x.bankProjection.nodes.keys()){
  const altered=structuredClone(x);
  altered.bankProjection.nodes.splice(index,1);
  assert.throws(()=>bankSource(altered),/unbound/);
}
// Check the verifier independently, including a well-typed address
// whose word source has been moved outside the authorized interval.
const verify=execution=>{
  const reached=new Set(['platform']);
  const bind=(name,_,needs)=>{
    assert.ok(!reached.has(name)&&needs.every(k=>reached.has(k)));
    reached.add(name);
    return name;
  };
  bankFlow(bind,execution,'platform',record.modelKappa);
  assert.ok(reached.has('bank.published'));
};
verify(x);
for(const [i,node] of x.bankProjection.nodes.entries()){
  for(const j of node.args.keys()){
    const altered=structuredClone(x);
    altered.bankProjection.nodes[i].args[j]=node.args[j]==='base'?'limit':'base';
    assert.throws(()=>verify(altered),node.id+' argument '+j);
  }
}
const renamed=structuredClone(x);
renamed.bank.fields.length[0][0]='encodedLength';
renamed.bank.fields.payload[0][2]='encodedLength';
assert.equal(bankSource(renamed),source);
console.log('Refused',invalid.length,'unauthorized grants and',x.bankProjection.nodes.length,'missing terms');
