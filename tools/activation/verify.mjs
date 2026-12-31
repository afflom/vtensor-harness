import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {readObjects} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {product} from '../../src/prism/qwen.mjs';
import {dictionary} from '../../native/continuous/model.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../continuous/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {plan as compare} from '../continuous/browser-pair.mjs';
import {lower as control} from '../continuous/site.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import {validate} from '../readiness/verify.mjs';
import {deployed} from '../equations/verify.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {runtimeAsset} from '../stream/host.mjs';
import {probe} from './probe.mjs';
import {lower} from './site.mjs';

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
const parent='prism/continuous';
const positive=n=>Number.isFinite(n)&&n>0;
const parse=path=>readFileSync(path,'utf8').trim().split('\n').map(row=>JSON.parse(row));
function trials(data,build,browser){
  const {linux,web,pairs}=data;
  const extents=product.shards.length;
  const bytes=dictionary.fixed.flat().reduce((sum,[a,b])=>sum+b-a,0);
  const order=['control','candidate','candidate','control'];
  const before=read(parent,'result');
  const reference=read(parent,'browser');
  assert.deepEqual(linux.map(r=>r.provider),['original','native','native','native','native','original']);
  assert.deepEqual(linux.map(r=>r.workers),[1,1,extents,extents,1,1]);
  for(const row of linux){
    assert.equal(row.bytes,product.size);
    assert.equal(row.root,product.root);
    assert(positive(row.elapsedMs)&&row.logical>=row.bytes&&row.readBytes>=0);
  }
  assert.deepEqual(web.map(r=>r.startup),order.map(side=>
    (side==='control'?reference:browser).binding.modules.startup));
  for(const [i,r] of web.entries()){
    assert.equal(r.root,product.root);
    assert.equal(r.bytes,bytes);
    assert.equal(r.experts*dictionary.units,dictionary.coordinates);
    assert(positive(r.elapsedMs)&&r.elapsedMs<=r.activationMs);
    assert.equal(r.launched,order[i]==='control'?0:extents);
  }
  assert.deepEqual(pairs.map(p=>p.executableSha256),order.map(side=>
    (side==='control'?before.build:build).executableSha256));
  for(const row of pairs){
    const [first,again]=row.runs;
    assert.equal(row.weights,product.root);
    assert.equal(row.modelKappa,row.executableSha256===build.executableSha256?build.modelKappa:before.build.modelKappa);
    assert.deepEqual(row.task,before.cold.task);
    assert(positive(row.readyMs)&&row.readyMs<=row.dispatchMs);
    assert(row.observations.length&&row.observations.every(o=>o.max===before.cold.observations[0].max));
    assert.equal(row.runs.length,2);
    assert.equal(first.reused,false);
    assert.equal(first.modelKappa,row.modelKappa);
    assert.deepEqual(first.work,before.cold.runs[0].work);
    assert(positive(first.elapsedMs)&&again.elapsedMs>first.elapsedMs);
    assert.equal(again.reused,true);
    assert.equal(first.receiptKappa,again.receiptKappa);
    assert.deepEqual(again.work,{prefill:0,generated:0});
    for(const run of row.runs){
      assert.equal(run.content,before.cold.runs[0].content);
      assert.equal(run.fulfillment.state,'Settled');
    }
  }
}
export async function plan(dir,artifact){
  const {validation}=read(dir,'emission');
  const {build,teams}=read(dir,'result');
  const data=read(dir,'scans'),browser=read(dir,'browser');
  const previous=read(parent,'emission').validation.prismModel;
  const {runtime,execution}=validation.prismModel.facets.desiredState;
  const model=structuredClone(previous);
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  assert.equal(validation.modelKappa,build.modelKappa);
  assert.equal(build.weights,product.root);
  assert.notEqual(build.patchKappa,model.facets.desiredState.runtime.patchKappa);
  model.facets.desiredState.runtime.patchKappa=build.patchKappa;
  model.facets.desiredState.runtime.native.verifier=data.verifier;
  model.facets.desiredState.execution.schedule.previousProvider=runtime.native.providerSha256;
  const {modelKappa,...body}=model;
  assert.equal(identity(body),build.modelKappa);
  model.modelKappa=build.modelKappa;
  assert.deepEqual(validation.prismModel,model);
  assert.deepEqual(read(dir,'contractions').checks,read(parent,'contractions').checks);
  const workers=validate(teams,execution.context.parallelSequences);
  if(artifact){
    verifyBrowser(browser,artifact);
    assert.deepEqual(data.site,current());
    assert(Object.keys(data.site).some(path=>path.endsWith('.js')&&
      readFileSync(path,'utf8').includes('Incompatible verification demand')));
  }else verifyOutcomes(browser);
  const {compiled,...binding}=await lower();
  assert.deepEqual(browser.binding,binding);
  assert.equal(browser.wasmSha256,read(parent,'browser').wasmSha256);
  assert.deepEqual(browser.equations.contract,execution.schedule.equations.contract);
  trials(data,build,browser);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const parentProof=add('admitted-arithmetic',await prior(parent));
  const ordered=add('ordered-extent-demand',[product.root,dictionary.key,source('native/activation/domain.mjs')],parentProof);
  const native=add('linux-file-descriptor',[data.verifier,data.lengths,
    ...['stream.c','build.sh','receipt.mjs'].map(f=>source('native/activation/'+f))],ordered);
  const web=add('browser-snapshot',[binding,data.site,...['browser','site','snapshots','worker'].map(
    key=>source('tools/activation/'+key+'.mjs'))],ordered);
  const workload=add('unchanged-numerical-provider',[build,workers,delivery(dir)],native);
  const outcomes=add('browser-outcomes',browser,web);
  const fresh=read(dir,'browser-pair');
  const comparison=await compare(fresh,[(await control()).compiled,compiled]);
  const completion=add('browser-pair',[comparison,source('tools/activation/browser-pair.mjs')],outcomes);
  add('verified-observations',[data,...['probe','scan','paired.sh','compare-browser','measure','verify']
    .map(f=>source('tools/activation/'+f+(f.endsWith('.sh')?'':'.mjs')))],completion,workload);
  return {action:'create',initialCredits:build.credits,steps};
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,work]=process.argv.slice(2);
  if(work){
    const build=read(dir,'result').build;
    const tree=join(work,'release/.local');
    const runtime=join(tree,'build/native/build');
    const verifier=kappa(readFileSync(join(runtime,'bin/verify-stream')));
    const [manifest,...objects]=readObjects(runtimeAsset(readFileSync(join(tree,'prism')),build).runtime);
    const {entries}=JSON.parse(Buffer.from(manifest));
    const i=entries.findIndex(e=>e.path==='bin/verify-stream');
    assert(i>=0);
    assert.equal(kappa(objects[i]),verifier);
    assert.equal(entries[i].kappa,verifier);
    const lengths=await probe(runtime);
    const pairs=['control-control','control-candidate','candidate-candidate','candidate-control']
      .map(f=>read(join(work,'pairs'),f));
    writeRecord(join(dir,'scans.json'),{linux:parse(join(work,'scan.log')),
      web:parse(join(work,'browser-scan.log')),pairs,site:current(),verifier,lengths});
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,deployed())));
  }
  console.log(await verify(dir));
}
