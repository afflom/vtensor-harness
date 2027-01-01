import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {envelope,validate} from '../visit-price/receipt.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {checkJoins} from '../joins/observe.mjs';
import {disclosure} from '../quotient/support.mjs';
import {plan as acquisition} from '../critical/lower.mjs';
import {bound,certify} from './bound.mjs';
import {witness} from './witness.mjs';
import {compile,lower,names} from './lower.mjs';
import parent from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import previous from '../../prism/quotient/prefill.json' with {type:'json'};

const read=(dir,k)=>JSON.parse(readFileSync(join(dir,k+'.json')));
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const tasks={prefill:'prefill',generation:'trial'};
export function account(sample,reference){
  verifyRun(sample,reference);
  checkJoins(sample.pins,sample.elapsedMs);
  const {support:s,pins:p}=sample;
  assert.equal(sample.operands,reference.operands);
  assert.equal(sample.usage.cached,0);
  assert.deepEqual(Object.keys(s).sort(),[...names].sort());
  assert(Object.values(s).every(n=>Number.isSafeInteger(n)&&n>=0));
  for(const [key,field] of Object.entries({columns:'transportColumns',terms:'routeMacs',
    experts:'transportProducts',coefficients:'routeCoefficients'})){
    assert.equal(s[key],p[field]);
    assert.equal(p[field],reference.pins[field]);
  }
  assert(s.projections>0&&s.projections<=s.experts&&s.experts<=s.columns&&s.columns<=s.outputRows);
  assert(s.emptyLeaves<=s.experts&&s.duplicateRows<=s.outputRows);
  assert.equal(s.emptyLeaves===0,s.emptyBytes===0);
  const {levels}=compile(),summary={};
  let absent=s.coefficients,empty=s.terms;
  for(const [level,width] of Object.entries(levels)){
    const count=field=>s[level+'_'+field];
    const fields=['empty','duplicate','opposite','proportional','independent'];
    const row=Object.fromEntries(fields.map(field=>[field,count(field)]));
    assert.equal(Object.values(row).reduce((a,b)=>a+b),s.terms);
    row.absent=count('absent');
    assert(Object.values(row).every(n=>n%width===0));
    // Absent refers to a coefficient position unused by every column.
    // Empty denotes zero applications and can include many incidences.
    assert(row.absent<=row.empty&&row.absent<=absent&&row.empty<=empty);
    assert(row.independent>=s.coefficients-row.absent);
    if(s.experts===s.columns)assert.equal(row.independent+row.empty,s.terms);
    absent=row.absent;
    empty=row.empty;
    summary[level]={width,...row};
  }
  assert.equal(summary.scalar.independent+summary.scalar.absent,s.coefficients);
  return {summary,duplicateRows:s.duplicateRows,emptyLeaves:s.emptyLeaves,emptyBytes:s.emptyBytes,
    columns:s.columns,rows:s.outputRows,terms:s.terms,coefficients:s.coefficients,
    readers:sample.sourceBytes,transport:sample.transportPeakBytes,runtime:sample.runtimePeakBytes};
}

function bindings(certificate){
  const {images,witnesses,law}=certificate;
  const files=['prism/obligations/column-fibres.mjs','prism/obligations/support.mjs',
    'prism/obligations/resolution.mjs','prism/obligations/evaluate.mjs',
    'prism/products/rows.rs','prism/products/packed.rs','prism/products/disclosed.rs','tools/packed-simd.rs',
    'test/browser-column-fibres.test.mjs',...['bound.mjs','witness.mjs','witness.rs','build.sh','qualify.sh','lower.mjs','measure.sh','observe.mjs','verify.mjs',
      '../quotient/lower.mjs','../quotient/support.mjs','../linear-use/lower.mjs','../linear-use/probe.mjs',
      '../dispatch/lower.mjs','../dispatch/diagnostic.mjs','../residual/bind.mjs','../critical/lower.mjs',
      '../visit-price/receipt.mjs'].map(k=>'tools/column-fibres/'+k)];
  const {domain,levels,scope,codec,program}=compile();
  return {source:identity(files.map(f=>[f,identity(readFileSync(f,'utf8'))])),
    provider:identity({module:parent.wasmSha256,worker:parent.worker,scope}),
    frontier:acquisition.key,capacity:identity({domain,levels,codec,images,witnesses,law}),visits:program.key,
    delivery:identity({module:parent.wasmSha256,worker:parent.worker,diagnosticOnly:true})};
}
function capture(dir){
  const binding=read(dir,'binding');
  const root=join(dir,'..'),file=prefix=>join(root,prefix,'esm/wasm/wllama.wasm');
  assert.equal(hash(file('control')),parent.wasmSha256);
  const candidate=hash(file('meter'));
  assert.notEqual(candidate,parent.wasmSha256);
  const {target,proof}=lower(readFileSync(join(root,'wasm/qualified.c'),'utf8'));
  assert.deepEqual(binding,proof);
  assert.equal(target,readFileSync(join(root,'wasm/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.c'),'utf8'));
  return {binding,candidate};
}
export function plan(dir){
  const {binding,candidate}=read(dir,'linked');
  assert.deepEqual(binding,read(dir,'binding'));
  const records={},analysis={};
  for(const [key,reference] of Object.entries(tasks)){
    const run=records[key]=read(dir,key);
    assert.equal(run.module,candidate);
    assert.equal(run.workers,parent.activation.workers);
    analysis[key]=account(run,parent.runs[reference]);
  }
  const {support:s}=records.prefill;
  assert.equal(s.terms-s.scalar_empty,previous.support.nonzero);
  assert.equal(s.outputRows,previous.support.checkedRows);
  assert.equal(s.block_empty,previous.support.empty*binding.domain.width);
  // The existing separating witnesses apply to the same complete prompt.
  const separating=disclosure({...records.prefill,support:{blocks:s.terms/binding.domain.width,
    empty:s.block_empty/binding.domain.width}},binding.domain);
  assert.deepEqual(separating,read('prism/quotient','support'));
  const coverage=bound(witness(),analysis.prefill.summary);
  const [{start}]=coverage.images;
  assert.equal(s.terms%binding.domain.width,0);
  const scales=separating.demandedBlocks*start;
  const integerBytes=separating.coefficientBytes-scales;
  assert(integerBytes>=coverage.upperBytes);
  analysis.coverage={...coverage,scales,integerBytes,requiredIntegerBytes:integerBytes-coverage.upperBytes};
  const graph=envelope({...bindings(coverage),dispatch:identity({binding,candidate}),lifecycle:identity(separating),
    fresh:identity(records),comparison:identity(analysis)});
  return {graph,analysis};
}
export function publicVerify(dir){
  const graph=validate(read(dir,'graph'));
  const {levels}=compile();
  const certificate=certify(witness(),levels);
  for(const [id,value] of Object.entries(bindings(certificate)))assert.equal(graph.steps.find(s=>s.id===id).payloadKappa,value);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='prepare'){
    writeRecord(join(dir,'linked.json'),capture(dir));
    const {graph,analysis}=plan(dir);
    writeRecord(join(dir,'graph.json'),graph);
    writeRecord(join(dir,'analysis.json'),analysis);
  }else{
    if(mode==='replay')assert.deepEqual(plan(dir),{graph:read(dir,'graph'),analysis:read(dir,'analysis')});
    console.log(publicVerify(dir));
  }
}
