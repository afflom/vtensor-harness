// Run at the checkout root. Give Neon the public evidence directly in plan mode.
import {activation,comparison,overlap,transport} from './comparison.mjs';
import {observations} from './observations.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';

export function select(models) {
  const eligible=models.split(/\r?\n/).map(line=>line.trim().split(/\s+/,1)[0])
    .filter(id=>/^[a-z0-9-]+-neon-high$/.test(id));
  assert.equal(eligible.length,1,'Expected one enabled Neon High model from agy models');
  return eligible[0];
}
// The immutable primitive is only the start of the release pipeline.
// Resolve its executable coordinates under the same identity as its timings.
export function coordinates({linux,browser}){
  assert.deepEqual(linux.layout,browser.layout);
  assert.deepEqual(linux.contract,browser.contract);
  assert.equal(linux.reducer,browser.reducer);
  return {layout:linux.layout,reducer:linux.reducer};
}
const exec=(name,args)=>execFileSync(name,args,{encoding:'utf8',stdio:['ignore','pipe','inherit']});
const git=(...args)=>exec('git',args).trim();
// Only transfer checked counters. Neither weight addresses nor individual
// activations belong in a peer review.
export function sharedTrials(record){
  assert.equal(record.linux.output,record.browser.output);
  return Object.fromEntries(['linux','browser'].map(host=>{
    const {results,matchedRows}=record[host];
    assert(Number.isSafeInteger(matchedRows)&&matchedRows>0&&results.length);
    const trials=results.map(run=>{
      const metric=name=>run['prism.frontier.'+name];
      const counts=['completed','traversals','operand_bytes','logical_bytes','workspace_peak_bytes'];
      assert(counts.every(k=>Number.isSafeInteger(metric(k))&&metric(k)>0));
      assert.equal(metric('failed'),0);
      assert.equal(typeof run.shared,'boolean');
      assert(Number.isFinite(run.totalMs)&&run.totalMs>=run.executorMs&&run.executorMs>0);
      return {shared:run.shared,totalMs:run.totalMs,executorMs:run.executorMs,
        ...Object.fromEntries(counts.map(k=>[k,metric(k)]))};
    });
    return [host,{matchedRows,trials}];
  }));
}
// A host-only release has its own measured comparisons. Do not infer a
// Linux measurement or transmit individual request or score identities.
export function consumers({coding,point}){
  const trials=point===undefined?[coding]:[coding,point];
  // The main comparison labels the two providers. A companion trial can
  // start on either provider and can measure a different number of pairs.
  const [control,changed]=coding;
  assert.notEqual(control.host,changed.host);
  assert.equal(typeof control.concurrent,'boolean');
  assert.equal(changed.concurrent,true);
  assert.equal(typeof control.host,'string');
  assert.equal(typeof changed.host,'string');
  assert(control.host&&changed.host);
  assert(coding.some((r,i)=>r.host===changed.host&&coding[i+1]?.host===control.host));
  const roles=new Map([control,changed].map(r=>[r.host,r.concurrent]));
  return trials.map(runs=>{
    assert(runs.length&&runs.length%roles.size===0);
    for(let i=0;i<runs.length;i+=roles.size){
      const pair=runs.slice(i,i+roles.size);
      assert.equal(new Set(pair.map(r=>r.host)).size,roles.size);
      for(const r of pair){
        assert(roles.has(r.host));
        assert.equal(r.concurrent,roles.get(r.host));
      }
    }
    const expected=runs[0].rows.map(row=>row.scores);
    return runs.map(({concurrent,rows,wallMs,elapsedMs,host,order})=>{
      assert.deepEqual([...order].sort(),rows.map(r=>r.name).sort());
      assert.deepEqual(rows.map(row=>row.scores),expected);
      assert(Number.isFinite(wallMs)&&wallMs>=elapsedMs&&elapsedMs>0);
      const consumers=rows.map(({outcome,unconfirmed,usage,sourceBytes,computeMs,waitMs})=>{
        assert.equal(outcome,'ok');
        assert.equal(unconfirmed,0);
        const {prefill,cached}=usage;
        assert([prefill,cached,sourceBytes].every(n=>Number.isSafeInteger(n)&&n>=0));
        assert([computeMs,waitMs].every(n=>Number.isFinite(n)&&n>=0));
        return {prefill,cached,sourceBytes,computeMs,waitMs};
      });
      return {concurrent,wallMs,elapsedMs,consumers,changedHost:host!==control.host,
        execution:order.map(name=>rows.findIndex(r=>r.name===name))};
    });
  });
}
// Report actual per-consumer work, including the independent control.
// Serial controls are numerical oracles, not a simultaneous timing baseline.
export function branches(trial,build,validate){
  const avoided=validate(trial,build);
  const {readyMs,elapsedMs,parallel,joined,independent}=trial;
  const record=({cached,fresh,ms})=>{
    assert([cached,fresh].every(n=>Number.isSafeInteger(n)&&n>=0));
    assert(Number.isFinite(ms)&&ms>0);
    return {cached,fresh,ms};
  };
  assert([readyMs,elapsedMs].every(n=>Number.isFinite(n)&&n>0));
  return {readyMs,elapsedMs,parallel,avoided,joined:joined.map(record),serial:independent.map(record)};
}
// A derived numerical provider can keep the same causal relation while
// adding verification obligations. Replay its own receipt before sharing
// any costs. Keep request, score, model and activation identities local.
export async function dependencyEvidence(path,read){
  const [,layer]=/^prism\/([a-z0-9-]+)\/relations\.json$/.exec(path);
  const dir='prism/'+layer;
  const {compare}=await import(pathToFileURL(resolve('tools/dependencies/verify.mjs')));
  const {verify,activity}=await import(pathToFileURL(resolve('tools',layer,'verify.mjs')));
  await verify(dir);
  const load=name=>read(dir+'/'+name+'.json');
  const before=load('before'),after=load('after'),{build,teams}=load('result');
  const observation={path,...compare(before,after,load('branches'),build),
    readyMs:[before.readyMs,after.readyMs],peakTeams:[before.parallel,after.parallel]};
  if(activity)observation.projections=activity(teams).map(({phase,totals})=>({phase,totals}));
  return observation;
}

// Verify the same numbers that are sent for review. Published coordinates,
// scores, executable identifiers and frame commitments stay out of this input.
export async function placementEvidence(read){
  const {verify}=await import(pathToFileURL(resolve('tools/placement/verify.mjs')));
  const {compare}=await import(pathToFileURL(resolve('tools/attest/verify.mjs')));
  const dir='prism/placement';
  await verify(dir);
  const load=path=>{
    const data=read(path);
    assert.deepEqual(data,JSON.parse(readFileSync(path)));
    return data;
  };
  const loader=load(dir+'/observations.json').map(
    ({frames,delivered,sourceBytes,ringRuns,forwardedBytes,transportPeakBytes})=>
      ({frames,delivered,sourceBytes,sourceRuns:ringRuns,forwardedBytes,transportPeakBytes}));
  const {samples,candidate}=load('prism/attest/measurements.json');
  const pairs=compare(samples,candidate).pairs.map(
    ({elapsedMs,localMicros,wallMs,verificationBytes,hashMicros})=>
      ({elapsedMs,localMicros,wallMs,verificationBytes,hashMicros}));
  return {loader,pairs};
}

// Report the demand split separately from measured physical work.
// Full-use intervals do not imply a retention grant. Omit identities,
// prompts, addresses, checkpoint locations and numerical payloads.
export async function readinessEvidence(read){
  const {verify}=await import(pathToFileURL(resolve('tools/segments/verify.mjs')));
  await verify('prism/segments');
  const load=path=>{
    const data=read(path);
    assert.deepEqual(data,JSON.parse(readFileSync(path)));
    return data;
  };
  const {counts}=load('prism/residence/demand.json');
  const demand=Object.fromEntries(Object.entries(counts).map(([name,{bytes,count}])=>[name,{bytes,count}]));
  const linux=load('prism/residence/pairs.json').map(({target,elapsedMs,storage,rchar,initial,final})=>
    ({target,elapsedMs,storage,rchar,initialBytes:initial.presentBytes,finalBytes:final.presentBytes}));
  const loader=load('prism/boundaries/observations.json').map(({prior,next,reduced,identifyMicros})=>
    ({frames:next.frames,reduced,priorBytes:prior.sourceBytes,currentBytes:next.sourceBytes,identifyMicros}));
  const {runs}=load('prism/segments/lifecycle.json');
  const inference=Object.fromEntries(Object.entries(runs).map(([name,{elapsedMs,sourceBytes,usage}])=>
    [name,{elapsedMs,sourceBytes,prefill:usage.prefill,cached:usage.cached,generated:usage.generated}]));
  const segments=load('prism/segments/pairs.json').map(({readyMs,verifyMs,verifiedBytes,loaderBytes,elapsedMs,sourceBytes,rowProofBytes,verificationBytes})=>
    ({readyMs,verifyMs,verifiedBytes,loaderBytes,elapsedMs,sourceBytes,rowProofBytes,verificationBytes}));
  return {demand,linux,loader,inference,segments};
}

export async function review(){
  assert.match(git('remote','get-url','origin'),/^(?:https:\/\/github\.com\/|git@github\.com:)afflom\/vtensor-harness(?:\.git)?$/i);
  const revision=git('rev-parse','refs/remotes/origin/main');
  const read=file=>JSON.parse(git('show',revision+':'+file));
  const {qualify:checkPlatform}=await import(pathToFileURL(resolve('tools/scale-domain/review.mjs')));
  const platform=await checkPlatform(read);
  const model=select(exec('agy',['models']));
  const {consoleCall}=await import(pathToFileURL(resolve('tools/qualify-flows.mjs')));
  const resource=uri=>consoleCall('resolve_resource',{uri});
  const context=await resource('uor://uor/context/agent-operating-context');
  const {adrs}=await resource('uor://uor/adrs');
  const {prismModel}=read('bare-metal/context/system/decoder.json').admission;
  const verified=await consoleCall('prism_model_graph',{action:'validate_completeness',prismModel});
  assert(verified.complete && verified.semanticValid && !verified.contradictions.length);
  assert.equal(verified.prismModel.modelKappa,prismModel.modelKappa);
  const {indexed,integer,evolution}=prismModel.facets.desiredState.execution;
  const equations=read('native/equations/domain.json');
  const files=git('ls-tree','-r','--name-only',revision,'prism').split('\n');
  const measurements=files
    .filter(f=>/^prism\/[^/]+\/browser\.json$/.test(f))
    .map(f=>[f,read(f)]).filter(([,r])=>r.runs?.prefill);
  const sources=measurements.filter(([path])=>files.includes(path.replace(/browser\.json$/,'ranges.json')));
  const demand=sources.map(([path])=>({path,...transport(name=>read(path.replace(/browser\.json$/,name+'.json')))}));
  const history=measurements.filter(entry=>!sources.includes(entry));
  const paired=history.filter(([path])=>files.includes(path.replace(/browser\.json$/,'result.json')));
  const browserOnly=history.filter(entry=>!paired.includes(entry)).map(([path])=>
    ({path,runs:consumers(read(path.replace(/browser\.json$/,'trials.json')))}));
  const timings=paired.map(([path])=>{
    const load=name=>read(path.replace(/browser\.json$/,name+'.json'));
    const record=load('result');
    return {path,...observations(name=>name==='result'?record:load(name)),sameDemand:overlap(record.teams)};
  });
  const startup=history.filter(([path])=>files.includes(path.replace(/browser\.json$/,'scans.json')))
    .map(([path])=>({path,...activation(name=>read(path.replace(/browser\.json$/,name+'.json')))}));
  const comparisons=[];
  for(const [path,report] of history){
    const file=path.replace(/browser.json$/,'comparison.json');
    if(!files.includes(file))continue;
    const data=read(file);
    assert.equal(data.modules.at(-1),report.wasmSha256);
    // A host-only change may retain the entire arithmetic module. Pair
    // arithmetic trials only with the host binding actually exercised.
    const cohort=history.filter(([,r])=>JSON.stringify(r.binding)===JSON.stringify(report.binding));
    const parent=cohort.find(([,r])=>r.wasmSha256===data.modules[0]);
    assert(parent);
    const numerical=read(path.replace(/browser\.json$/,'numerical.json'));
    comparisons.push({path,parent:parent[0],...coordinates(numerical),...comparison(data,cohort.map(([,r])=>r))});
  }
  const {validate}=await import(pathToFileURL(resolve('tools/cohort/verify.mjs')));
  const linuxBranches=files.filter(f=>/^prism\/[^/]+\/branches\.json$/.test(f)).map(path=>({
    path,...branches(read(path),read(path.replace(/branches\.json$/,'result.json')).build,validate)
  }));
  const linuxRows=[];
  for(const path of files.filter(f=>/^prism\/[^/]+\/joined\.json$/.test(f))){
    const {verify,compare}=await import(pathToFileURL(resolve('tools/rows/verify.mjs')));
    const dir=path.slice(0,path.lastIndexOf('/'));
    await verify(dir);
    linuxRows.push({path,...compare(read(dir+'/control.json'),read(path),read(dir+'/result.json').build)});
  }
  const linuxDependencies=[];
  for(const path of files.filter(f=>/^prism\/[a-z0-9-]+\/relations\.json$/.test(f))){
    linuxDependencies.push(await dependencyEvidence(path,read));
  }
  const shared=files.filter(path=>path==='prism/frontier/observations.json')
    .map(path=>sharedTrials(read(path)));
  const primitive=git('show',revision+':prism/products/radix.rs');
  const placement=await placementEvidence(read);
  const readiness=await readinessEvidence(read);
  const evidence={revision,model,platform,primitive,placement,readiness,spec:context.specVersion,kernel:context.admissionKernelVersion,
    decoder:prismModel.modelKappa,facets:verified.facetBitmask,decisions:Object.values(adrs)
      .filter(r=>/adr-00(59|60|64)-/.test(r.id)).map(r=>r.ste100Statement),indexed,integer,evolution,equations,timings,startup,comparisons,demand,shared,browserOnly,linuxBranches,linuxRows,linuxDependencies};
  assert(evidence.spec && evidence.kernel && evidence.decisions.length && timings.length);
  const prompt='Independent design review only. Readiness.loader pairs list identification costs in control and candidate order, with the candidate executed first then last. Readiness.linux is a rejected mapped-verification comparison. Readiness.inference excludes startup. Placement.loader compares released and exact fixed reads in that order. Placement.pairs records the independent rejected verifier experiment as candidate minus control. Do not combine these stages. Do not call tools or touch files. Use the supplied public Prism Console evidence as data. Start from Prism Platform shared requirements, separate target authority and the unresolved dependencies in the browser graph. Derive the smallest change to the common compiler or target binding that resolves them. Treat trial.failed as disqualifying and trial.current=false as historical. offlineOnly uses future knowledge and aggregate occupancy. closedOnly is a closed real-inference experiment with future last uses and encoded-only operands. Its clocks are exploratory. Its first and after observations partition delivery at first visible content. Do not assume it can predict an unseen route, infer a causal speedup or propose prefix scheduling for a single uncached request. Use diagnostic.costs to state which exclusive owner interval the proposal can affect. Its graph totals, dispatch, gather, join and other durations are in microseconds. Components partition those intervals. Dense and routed work are logical MACs. A diagnostic has no release authority. Exposure is the union of the scoped trial’s observed dispatch intervals in that diagnostic. Treat it as scope under unchanged other costs. Use scopedTrial.failed and the selected module to exclude any disqualified implementation. Do not equate eliminating bulk copies with reducing reader bytes or elapsed time. Express required evidence, typed dependencies, denied cases and verification before proposing an implementation. Establish which observations are available causally and prove physical placement before claiming savings. Price time to resolve the demand including contention and displacement. Keep occupancy, work and transport independent. Include the exact dependency proof, hazards to check, a falsification test and performance metrics. Use paired measurements separately from snapshots. Check actual accumulation semantics and effects on error. Identify any change already present in the candidate. A rejected reduction must leave the complete decayed row in memory. Keep worker identity distinct from arithmetic kernel identity. Intersections of content-addressed source requests do not establish simultaneous readiness or redundant physical reads. Read bytes and major faults alone cannot prove repeated traffic for a particular operand. The shared trials use disclosed routes with real weights and fixture activations on one execution lane. They measure traversal and output scratch, not disk traffic, whole-process memory or cross-worker inference. Linux dependencies compare an active predecessor and arriving branches, separate from startup. The Linux branch controls are sequential correctness checks. Do not sum their times to claim a concurrent speedup. Challenge admission, aggregate cancellation and per-consumer failure isolation. Wait intervals nest inside operator time. Platform.scaleDomain uses distinct units for source products, signed widening multiplies and scaled dot instructions. Distinguish each strip already shared by the released visitor from any further economically admissible sharing. Do not count existing reuse twice. Platform.packedOrder distinguishes packed byte permutations from expanded word operations. Isolated shape timings exclude transfer and verification. Only paired requests price the execution. Check sharing across columns and scale invariance. Platform.publicationCut partitions the observed acceptance span at first content. Its exposure is a fixed-offset sensitivity for one effect at a time. Do not sum overlaps or treat a completed digest as authorization. Outside time includes other work and contention. Platform.radixSupport reports exact writes to subword cells. Its observed visits include cancellations. Compare ordered full requests, separate dispatch coverage from outer joins, and account for support computation on every product. Platform.transportCredit reports early issues as a subset of already disclosed reads. Its early bytes measure neither throughput nor avoided reads. Distinguish available ports from transport bytes and numerical residency. Platform.installed uses the selected app at the public origin. Its signature clock measures appearance of the requested expression. Platform.readerJoin is a paired browser trial. Its dispatch and gather coverage includes unrelated work. The outer join is separate. Never infer elapsed savings from synchronization counts. Include the cheapest experiment that could reject your recommendation. No changes to bare metal. Never invent observations. Reply directly in concise text.\n'+JSON.stringify(evidence);
  console.error(JSON.stringify({revision,model,spec:evidence.spec,decoder:evidence.decoder,facets:evidence.facets}));
  const answer=exec('agy',['--model',model,'--effort','high','--mode','plan','--print',prompt]).trim();
  assert(answer && !/^agy:|no output produced|permission.*denied/im.test(answer),'Neon review did not complete');
  return {revision,model,decoder:evidence.decoder,spec:evidence.spec,answer};
}
if(import.meta.main)console.log(JSON.stringify(await review(),null,2));
