// Audit every shipped grammar and entered observer. Independently replay
// the executable projection in a separate process with just the receipts.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,openSync,closeSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
import {bindBoard} from '../system/board.mjs';
import {frameABI,frameProgram} from '../system/operators.mjs';
import {adapter} from '../system/frames.mjs';

const root=resolve(process.env.HARNESS||'../..');
const compiler=await runtimeCompiler(root);
const read=path=>readFileSync(path,'utf8');
const receipt=read('system/console.json');
const parent=compiler.admit(JSON.parse(receipt));
const platform=bindBoard(compiler,parent);
const grant=platform.execution.frames;
const test=(x,g=grant)=>frameABI(x,compiler.kappa,g);
const sample=name=>compiler.admit(JSON.parse(read('examples/'+name+'.json'))).execution;
const linear=sample('linear');
const signal=sample('signal');
const bank=sample('bank');
const integral=sample('integral');
// Mathematical expressions survive a change in acquisition and scheduling.
assert.deepEqual(bank.indexed,integral.indexed);
assert.deepEqual(bank.workloads,integral.workloads);
assert.deepEqual(test(bank).frame,test(integral).frame);
function acquire(x){
  const [name]=Object.keys(x.workloads);
  const [out]=Object.keys(x.workloads[name].observations);
  return adapter(frameProgram(x.workloads,x.capability,name,out,{[x.capability]:test(x)}).transport);
}
assert.notEqual(acquire(bank),acquire(integral));
assert.equal(acquire(signal),acquire(integral));
assert.throws(()=>adapter(test(signal).plan),/unresolved input lifetime/);
const renamed={...linear,capability:'another'};
assert.deepEqual(test(renamed),test(linear));
for(const mutate of [
  (f,g)=>g.borrow='until dispatch',
  (f,g)=>g.team='overlapping',
  (f,g)=>g.stackBytes=0,
  (f,g)=>g.operators.push('foreign'),
  (f,g)=>g.operators=g.operators.filter(x=>x!=='map'),
  (f,g)=>g.window.capacity='all memory',
  (f,g)=>g.precision=g.precision.filter(t=>t!=='relaxed-load'),
  f=>f.extra='unmodeled effect',
  f=>f.requires[0][1]='carry',
  f=>f.requires[0][0]='always',
  f=>f.result[1][0]='span',
  f=>f.result[2][0]='unchecked',
  f=>f.result[2][4][1]='integer',
  f=>f.result[2][4][2]='carry',
  f=>f.result[2][4][3]='item',
  f=>f.result[2][4][2]=['span','tag'],
  f=>f.result[2][4].push('row'),
  f=>f.result[2][4].reverse(),
  f=>f.result[2][4].push('carry'),
  f=>f.result[2].push('unclaimed'),
  f=>f.publish='BAD{}',
  f=>f.result[2][3]='bad"format',
  (f,g,x)=>x.frameSha256='removed',
  (f,g,x)=>x.indexed.unused=x.indexed.contract,
  (f,g,x)=>x.workloads.matrix.observations.output='unknown'
]) {
  const x=structuredClone(linear),g=structuredClone(grant);
  mutate(x.frame,g,x);
  assert.throws(()=>adapter(test(x,g).plan),String(mutate));
}
const resolveCase=(x,result)=>test({...x,frame:{...x.frame,result}});
assert.throws(()=>resolveCase(bank,['map','tag','length','width',['observe','integer','item']]),/unbound carried/);
assert.throws(()=>resolveCase(signal,['observe','integer',['span','tag'],['span','tag']]),/ambiguous stream/);
assert.throws(()=>resolveCase(signal,['observe','integer','item']),/unbound frame/);

const results=[];
for(const file of readdirSync('examples').filter(f=>f.endsWith('.json')).sort()) {
  const evidence=read('examples/'+file);
  const address=read('examples/'+file.replace(/\.json$/,'.kappa')).trim();
  const {modelKappa,execution:x}=compiler.admit(JSON.parse(evidence));
  assert.equal(modelKappa,address);
  const abi=test(x);
  for(const [workload,graph] of Object.entries(x.workloads))for(const key of Object.keys(graph.observations)) {
    const {body,transport}=frameProgram(x.workloads,x.capability,workload,key,{[x.capability]:abi});
    const source=adapter(transport);
    const input={console:receipt,source:read('../inputs/products/lifecycle.rs'),workload:{evidence,root:address}};
    const dir=mkdtempSync(resolve(tmpdir(),'frame-link-'));
    let linked;
    try {
      const file=resolve(dir,'input.json');
      writeFileSync(file,JSON.stringify(input));
      const output=resolve(dir,'projection.rs');
      const fd=openSync(file,'r');
      try {
        const sink=openSync(output,'wx');
        try {
          execFileSync(process.execPath,['system/link.mjs',root,x.capability,workload,key],
            {stdio:[fd,sink,'inherit']});
        } finally { closeSync(sink); }
        linked=read(output);
      } finally { closeSync(fd); }
    } finally { rmSync(dir,{recursive:true}); }
    const program=compiler.kappa(Buffer.from(JSON.stringify([
      parent.modelKappa,platform.modelKappa,address,x.capability,workload,key,abi.frame,source,body
    ])));
    assert.equal(linked,'const PROGRAM:&str="'+program+'";\n'+body+'\n'+source+'\n');
    const leases=[];
    function owned(term){
      if(term.op==='fold'){
        owned(term.seed);
        owned(term.step);
      }else if(term.op==='map'||term.op==='collect'){
        leases.push({owner:term.op,type:term.type});
      }else assert.equal(term.op,'observe');
    }
    owned(transport.root);
    results.push({model:address,workload,observation:key,program,leases,
      computation:compiler.kappa(Buffer.from(body)),transport:compiler.kappa(Buffer.from(source))});
  }
}
assert.equal(new Set(results.map(r=>r.program)).size,results.length);
console.log(JSON.stringify({platform:platform.modelKappa,results},null,2));
