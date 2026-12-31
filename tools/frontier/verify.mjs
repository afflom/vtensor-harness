// Reconstruct the graph without a checkpoint or browser. Only public
// operation names, dependency edges and content addresses go to Console.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import contract from '../../prism/capabilities.json' with {type:'json'};
import parent from '../../prism/concurrent-products.json' with {type:'json'};
import service from '../../prism/lanes/result.json' with {type:'json'};
import {issue,check,writeRecord,consoleCall} from '../qualify-flows.mjs';
import {verify as baseline} from '../demand/verify.mjs';
import {relation} from './relation.mjs';
import {lower,fixture} from './lower.mjs';
const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file+'.json')));
const label=x=>typeof x==='string'&&isLabel(6,x);
const files=(...paths)=>paths.map(path=>kappa(readFileSync(path)));

export function validate(record,{routes,operands}){
  const {linux,browser,payload,program}=record;
  assert.equal(program,kappa(Buffer.from(lower())));
  assert(label(payload)&&label(browser.bundle)&&label(linux.output));
  assert.equal(linux.output,browser.output);
  const requests=routes.flat();
  const counts=operands.map((_,i)=>requests.filter(x=>x===i).length);
  assert(counts.every(n=>n>0));
  const rows=parent.observation.matchedRows/requests.length;
  const stride=operands[0].end-operands[0].from;
  for(const host of [linux,browser]){
    assert(label(host.artifact)&&host.setupMs>0);
    assert.equal(host.matchedRows,parent.observation.matchedRows);
    const orders=[false,true,true,false];
    assert.deepEqual(host.results.map(r=>r.shared),[...orders,...orders.map(b=>!b)]);
    for(const run of host.results){
      const metric=id=>run['prism.frontier.'+id];
      const count=run.shared?operands.length:requests.length;
      assert.equal(metric('completed'),requests.length);
      assert.equal(metric('failed'),0);
      assert.equal(metric('traversals'),count);
      assert.equal(metric('operand_bytes'),count*stride);
      assert.equal(metric('logical_bytes'),requests.length*stride);
      assert.equal(metric('workspace_peak_bytes'),rows*Float32Array.BYTES_PER_ELEMENT*
        (run.shared?Math.max(...counts):1));
      assert(run.totalMs>=run.executorMs&&run.executorMs>0);
    }
  }
}

export function plan(dir){
  const steps=[];
  function add(id,body,...requires){
    steps.push({id,payloadKappa:identity(body),requires});
    return id;
  }
  const {v,w}=read(dir,'emission');
  bindLifecycle({...contract,validation:v,wasm:w});
  assert.equal(w.blake3,contract.wasm.blake3);
  assert.equal(v.prismModel.modelKappa,contract.prismModel.modelKappa);
  const root=add('source-demand',baseline('prism/demand'));
  const admission=add('authority-and-readiness',[v,w,...files('src/prism/intent.mjs',
    'src/prism/frontier.mjs','src/prism/execution.mjs')],root);
  const control=add('ordered-control',[parent,fixture(),...files('tools/measure-concurrent.rs',
    'prism/products/rows.rs','prism/products/disclosed.rs','prism/products/concurrent.rs',
    'prism/products/grid.bin','prism/products/symbols.rs')],root);
  const record=read(dir,'observations');
  const data=relation();
  validate(record,data);
  const realization=add('private-refusals',[record.program,...files('tools/frontier/lower.mjs',
    'tools/frontier/build.sh','tools/frontier/driver.rs','test/physical-frontier.test.mjs')],control);
  const binding=add('verified-views',[record.payload,data,...files('tools/frontier/relation.mjs',
    'tools/frontier/replay.mjs','tools/frontier/measure.mjs','tools/demand/mappings.mjs',
    'prism/experts.json','prism/route-sample.json')],admission,realization);
  const active=data.routes.map((route,i)=>add('ready-'+i,route,binding));
  const groups=data.operands.map((_,i)=>{
    const consumers=active.filter((_,j)=>data.routes[j].includes(i));
    return add('traverse-'+i,parent.coordinates[i],binding,...consumers);
  });
  const folds=data.routes.flatMap((route,i)=>route.map((id,j)=>
    add('private-'+i+'-'+j,[i,j,id],groups[id],active[i])));
  const results=['linux','browser'].map(host=>add(host,record[host],...folds));
  add('equivalent-outputs',[record.linux.output,...files('tools/frontier/verify.mjs')],...results);
  return {action:'create',initialCredits:service.build.credits,steps};
}

export function verify(dir){return check(plan(dir),read(dir,'receipt'));}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue'||action==='compile');
  if(action==='compile'){
    const {prismModel}=contract;
    const v=await consoleCall('prism_model_graph',{action:'validate_completeness',prismModel});
    const w=await consoleCall('prism_compile',{action:'compile_wasm',prismModel});
    bindLifecycle({...contract,validation:v,wasm:w});
    assert.equal(w.blake3,contract.wasm.blake3);
    writeRecord(join(dir,'emission.json'),{v,w});
  }else{
    if(action)writeRecord(join(dir,'receipt.json'),await issue(plan(dir)));
    console.log(verify(dir));
  }
}
