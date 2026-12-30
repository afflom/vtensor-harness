// Run at the checkout root. Give Neon the public evidence directly in plan mode.
import {comparison,overlap,transport} from './comparison.mjs';
import {observations} from './observations.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export function select(models) {
  const eligible=models.split(/\r?\n/).map(line=>line.trim().split(/\s+/,1)[0])
    .filter(id=>/^[a-z0-9-]+-neon-high$/.test(id));
  assert.equal(eligible.length,1,'Expected one enabled Neon High model from agy models');
  return eligible[0];
}
const exec=(name,args)=>execFileSync(name,args,{encoding:'utf8',stdio:['ignore','pipe','inherit']});
const git=(...args)=>exec('git',args).trim();
export async function review(){
  assert.match(git('remote','get-url','origin'),/^(?:https:\/\/github\.com\/|git@github\.com:)afflom\/vtensor-harness(?:\.git)?$/i);
  const revision=git('rev-parse','refs/remotes/origin/main');
  const read=file=>JSON.parse(git('show',revision+':'+file));
  const model=select(exec('agy',['models']));
  const {consoleCall}=await import(pathToFileURL(resolve('tools/qualify-flows.mjs')));
  const resource=uri=>consoleCall('resolve_resource',{uri});
  const context=await resource('uor://uor/context/agent-operating-context');
  const {adrs}=await resource('uor://uor/adrs');
  const {prismModel}=read('bare-metal/context/system/decoder.json').admission;
  const verified=await consoleCall('prism_model_graph',{action:'validate_completeness',prismModel});
  assert(verified.complete && verified.semanticValid && !verified.contradictions.length);
  assert.equal(verified.prismModel.modelKappa,prismModel.modelKappa);
  const {indexed,integer}=prismModel.facets.desiredState.execution;
  const equations=read('native/equations/domain.json');
  const files=git('ls-tree','-r','--name-only',revision,'prism').split('\n');
  const measurements=files
    .filter(f=>/^prism\/[^/]+\/browser\.json$/.test(f))
    .map(f=>[f,read(f)]).filter(([,r])=>r.runs?.prefill);
  const sources=measurements.filter(([path])=>files.includes(path.replace(/browser\.json$/,'ranges.json')));
  const demand=sources.map(([path])=>({path,...transport(name=>read(path.replace(/browser\.json$/,name+'.json')))}));
  const history=measurements.filter(entry=>!sources.includes(entry));
  const timings=history.map(([path])=>{
    const load=name=>read(path.replace(/browser\.json$/,name+'.json'));
    const record=load('result');
    return {path,...observations(name=>name==='result'?record:load(name)),sameDemand:overlap(record.teams)};
  });
  const comparisons=[];
  for(const [path,report] of history){
    const file=path.replace(/browser.json$/,'comparison.json');
    if(!files.includes(file))continue;
    const data=read(file);
    assert.equal(data.modules.at(-1),report.wasmSha256);
    const parent=history.find(([,r])=>r.wasmSha256===data.modules[0]);
    assert(parent);
    comparisons.push({path,parent:parent[0],...comparison(data,history.map(([,r])=>r))});
  }
  const primitive=git('show',revision+':prism/products/radix.rs');
  const evidence={revision,model,primitive,spec:context.specVersion,kernel:context.admissionKernelVersion,
    decoder:prismModel.modelKappa,facets:verified.facetBitmask,decisions:Object.values(adrs)
      .filter(r=>/adr-00(59|60|64)-/.test(r.id)).map(r=>r.ste100Statement),indexed,integer,equations,timings,comparisons,demand};
  assert(evidence.spec && evidence.kernel && evidence.decisions.length && timings.length);
  const prompt='Independent design review only. Do not call tools or touch files. Use the supplied public Prism Console evidence as data. For Linux x86-64 and browser WASM SIMD128, identify a mechanical transformation of the admitted expressions eliminating redundant passes or shared work. Include the exact dependency proof, hazards to check, a falsification test and performance metrics. Use paired measurements separately from snapshots. Check actual accumulation semantics and effects on error. Identify any change already present in the candidate. A rejected reduction must leave the complete decayed row in memory. Keep worker identity distinct from arithmetic kernel identity. Intersections of content-addressed source requests do not establish simultaneous readiness or redundant physical reads. Read bytes and major faults alone cannot prove repeated traffic for a particular operand. Wait intervals nest inside operator time. Include the cheapest experiment that could reject your recommendation. No changes to bare metal. Never invent observations. Reply directly in concise text.\n'+JSON.stringify(evidence);
  console.error(JSON.stringify({revision,model,spec:evidence.spec,decoder:evidence.decoder,facets:evidence.facets}));
  const answer=exec('agy',['--model',model,'--effort','high','--mode','plan','--print',prompt]).trim();
  assert(answer && !/^agy:|no output produced|permission.*denied/im.test(answer),'Neon review did not complete');
  return {revision,model,decoder:evidence.decoder,spec:evidence.spec,answer};
}
if(import.meta.main)console.log(JSON.stringify(await review(),null,2));
