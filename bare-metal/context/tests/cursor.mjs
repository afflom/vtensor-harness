// Differential execution of the emitted read boundaries. A dependent pass
// needs a retained span. Independent reductions must consume one byte once.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
import {frameProgram,frameABI} from '../system/operators.mjs';
import {adapter} from '../system/frames.mjs';

const {admit,kappa}=await runtimeCompiler(process.env.HARNESS);
const read=p=>readFileSync(p,'utf8');
const execution=p=>admit(JSON.parse(read(p+'.json'))).execution;
const grant=execution('system/board').frames;
const signal=execution('examples/signal');
const integral=execution('examples/integral');
const derive=(x,key,g=grant)=>{
  const abi=frameABI(x,kappa,g);
  return frameProgram(x.workloads,x.capability,Object.keys(x.workloads)[0],key,{[x.capability]:abi});
};
const row=signal.indexed.sum;
const product={...row,state:[['s','i128',['one','i128'],['mul','s',['as_i128','x']]]]};
const residual={...row,ports:[...row.ports,['previous','i128','value',[]]],
  state:[['s','i128',['zero','i128'],['add','s',['sub',['as_i128','x'],'previous']]]]};
const workload=(indexed,nodes)=>({...signal,indexed,workloads:{example:{
  inputs:{data:'samples'},nodes,observations:{result:'y'}}}});
const dependent=workload({row,residual},[[['z'],'row','data'],[['y'],'residual','data','z']]);
const overflow=workload({product},[[['y'],'product','data']]);
const duplicate=workload({row,sub:signal.indexed.subtract},[
  [['a'],'row','data'],[['b'],'row','data'],[['y'],'sub','a','b']]);
const extent=workload({measure:signal.indexed.count},[[['y'],'measure','data']]);
for(const field of Object.keys(grant.observation)){
  const changed=structuredClone(grant);
  delete changed.observation[field];
  assert.throws(()=>derive(signal,'variation',changed));
}
const suite={variation:derive(signal,'variation'),energy:derive(integral,'output'),
  dependent:derive(dependent,'result'),product:derive(overflow,'result'),
  duplicate:derive(duplicate,'result'),extent:derive(extent,'result')};
const modules=[];
for(const [name,{body,transport}] of Object.entries(suite)){
  const retained=name==='dependent';
  assert.equal(transport.root.access,retained?'retained':'cursor');
  const source=adapter(transport);
  assert.equal(source.includes('frame.borrow('),retained);
  assert.equal(source.includes('heap::page_capacity('),retained);
  if(!retained){
    assert.equal(body.split('let sample=read()?;').length,2);
    assert.doesNotMatch(body+source,/Vec|alloc::/);
  }
  if(name==='duplicate')assert.equal(body.split('_next(count,').length,2);
  modules.push('mod '+name+' {use super::*;',body,source,
    'pub fn run(f:&mut Frame,l:&mut lifecycle::State)->Result<(),&\'static str>{App.execute(f,l)}','}');
}
const dir=mkdtempSync(join(tmpdir(),'frame-scan-'));
try{
  const source=join(dir,'test.rs'), exe=join(dir,'test');
  writeFileSync(source,[read('tests/cursor.rs'),...modules].join('\n'));
  execFileSync('rustc',['--edition=2021','--test','-O','-Coverflow-checks=yes',source,'-o',exe],{stdio:'inherit'});
  execFileSync(exe,[],{stdio:'inherit'});
} finally {rmSync(dir,{recursive:true,force:true})}
