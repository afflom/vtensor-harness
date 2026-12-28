// Compare committed observations. This never starts a model or executes code from a tag.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {identity} from '../src/prism/intent.mjs';
import {existsSync,readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';

function release(ref){
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
  const commit=ref&&git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
  const read=path=>JSON.parse(commit?git('show',commit+':'+path):readFileSync(path));
  const {version}=read('package.json');
  assert.ok(version&&!/[|\r\n]/.test(version));
  const archived=commit&&new Set(git('ls-tree','-r','--name-only',commit,'--','prism').split('\n'));
  const exists=path=>commit?archived.has(path):existsSync(path);
  const graphs=new Map();
  for(const [name,prefix] of [['Qwen ordered','trunk-'],['Qwen encoded','encoded-'],['Muse ordered','muse/']]){
    const result='prism/'+prefix+'comparison.json', costs='prism/'+prefix+'residency.json';
    if(exists(costs))graphs.set(name,{receipt:read(result),costs:read(costs)});
  }
  return {version,graphs,model:read('prism/harness-model.json').modelKappa,
    trial:read('prism/verification.json'),answer:read('prism/answer-trial.json')};
}

function check({trial,answer,model}){
  const {coding,control}=trial;
  for(const id of [model,trial.weights,trial.executableSha256])assert.ok(id);
  assert.equal(trial.modelKappa,model);
  assert.equal(answer.modelKappa,model);
  assert.equal(answer.weights,trial.weights);
  assert.equal(answer.executableSha256,trial.executableSha256);
  const first=answer.runs[0];
  assert.equal(first.modelKappa,model);
  assert.equal(first.reused,false);
  assert.ok(first.content&&answer.task);
  assert.ok(coding.task&&control.vector);
  assert.equal(first.work.prefill,first.usage.prefill);
  assert.equal(first.work.generated,first.usage.generated);
  assert.equal(first.fulfillment.state,'Settled');
  for(const run of [coding,control,first]){
    assert.equal(run.usage.cached,0);
    assert.equal(run.usage.prefill,run.usage.prompt);
    assert.ok(run.usage.prompt>0&&run.usage.generated>0);
  }
  assert.equal(coding.prompt.length,coding.usage.prompt);
  assert.equal(control.vector.prompt.length,control.usage.prompt);
  assert.equal(coding.native.length,coding.usage.generated);
  assert.equal(control.scores.length,control.usage.generated);
  assert.deepEqual(coding.native,coding.browser);
  assert.deepEqual(control.scores,control.browserScores);
  for(const arm of [control.native,control.browser]){
    assert.equal(arm.cache_n,0);
    assert.equal(arm.prompt_n,control.usage.prefill);
    assert.equal(arm.predicted_n,control.usage.generated);
  }
  return {coding,control,first};
}

// Per-position wall times are intervals. The physical counters are snapshots
// of cumulative work. Never add the latter or mix them into elapsed time.
function trajectory({receipt,costs}){
  assert.equal(costs.comparison,identity(receipt),'Unrelated trajectory costs');
  assert.equal(costs.steps.length,receipt.steps.length);
  assert.ok(costs.steps.length&&costs.scope);
  let elapsed=0;
  for(const step of costs.steps){
    assert.ok(Number.isFinite(step.ms)&&step.ms>=0);
    elapsed+=step.ms;
  }
  const last=costs.steps.at(-1);
  return {seconds:elapsed/1000,grant:last.poolCapacityBytes??last.capacity,
    reads:last.bytes,placement:last.poolPlanMicros,transport:last.transportBytes};
}

export function compare(before,after){
  const rows=[];
  const [a,b]=[before,after].map(check);
  assert.equal(before.trial.weights,after.trial.weights,'Different weight identities');
  const row=(name,x,y,places)=>{
    assert.ok([x,y].every(n=>Number.isFinite(n)&&n>=0),name);
    rows.push('| '+[name,x.toFixed(places),y.toFixed(places)].join(' | ')+' |');
  };
  const same=(x,y,fields)=>fields.every(k=>isDeepStrictEqual(x[k],y[k]));
  const fresh=(x,y)=>same(x.usage,y.usage,['prompt','prefill','generated']);
  const skipped=[];
  if(fresh(a.first,b.first)&&isDeepStrictEqual(before.answer.task,after.answer.task)
    &&isDeepStrictEqual(a.first.content,b.first.content)){
    row('Linux pipeline to settled answer (s)',a.first.elapsedMs/1000,b.first.elapsedMs/1000,2);
  }else skipped.push('settled answer');
  if(fresh(a.coding,b.coding)&&same(a.coding,b.coding,['task','prompt','native'])){
    const label='coding ('+a.coding.usage.prompt+' input, '+a.coding.usage.generated+' output)';
    row('Linux '+label+' (s)',a.coding.nativeMs/1000,b.coding.nativeMs/1000,2);
    row('Chromium '+label+' (s)',a.coding.browserMs/1000,b.coding.browserMs/1000,2);
    row('Chromium coding local reads (bytes)',a.coding.costs.localBytes,b.coding.costs.localBytes,0);
    row('Chromium coding repeat reads across requests (bytes)',a.coding.costs.crossReadBytes,b.coding.costs.crossReadBytes,0);
  }else skipped.push('coding');
  if(fresh(a.control,b.control)&&same(a.control,b.control,['vector','scores'])){
    for(const [key,name] of [['native','Linux'],['browser','Chromium']]){
      row(name+' generation, '+a.control.usage.generated+' tokens (tokens/s)',
        a.control[key].predicted_per_second,b.control[key].predicted_per_second,3);
    }
  }else skipped.push('generation');
  assert.ok(rows.length,'No comparable observations');
  const header=label=>['| '+label+' | v'+before.version+' | v'+after.version+' |',
    '| --- | ---: | ---: |'];
  const serving=rows.splice(0);
  const names=new Set([...(before.graphs?.keys()??[]),...(after.graphs?.keys()??[])]);
  const unmatched=[],carried=[];
  for(const name of names){
    const x=before.graphs?.get(name),y=after.graphs?.get(name);
    const left=x&&trajectory(x),right=y&&trajectory(y);
    if(!x||!y||x.costs.scope!==y.costs.scope||!isDeepStrictEqual(x.receipt,y.receipt)){
      unmatched.push(name);
      continue;
    }
    if(isDeepStrictEqual(x.costs,y.costs)){carried.push(name);continue;}
    const label=name+' ('+x.receipt.steps.length+' positions)';
    row(label+' elapsed (s)',left.seconds,right.seconds,2);
    row(label+' final grant (bytes)',left.grant,right.grant,0);
    row(label+' source reads (bytes)',left.reads,right.reads,0);
    if(left.transport!=null&&right.transport!=null)
      row(label+' backing reads (bytes)',left.transport,right.transport,0);
    if(left.placement!=null&&right.placement!=null)
      row(label+' placement (s)',left.placement/1e6,right.placement/1e6,2);
  }
  return [...header('Observation'),...serving,'',
    'Single runs on a shared host. Inputs had no cached prompt positions. Host load, resident weights and previous requests can differ. Chromium used local checkpoint files. Timings do not establish a speedup or regression.',
    ...(skipped.length?['','Omitted because the workload or result changed — '+skipped.join(', ')+'.']:[]),
    ...(rows.length?['',...header('Separate graph checks'),...rows,'',
      'Identical numerical receipts and measurement scope. Elapsed time includes comparison and excludes initial authentication and reference generation. Placement is part of elapsed time. These checks do not measure chat latency.']:[]),
    ...(carried.length?['','Identical existing measurements omitted for '+carried.join(', ')+'.']:[]),
    ...(unmatched.length?['','No matching pair of graph receipts and scopes for '+unmatched.join(', ')+'.']:[])].join('\n');
}

if(import.meta.main){
  const [from,to,...extra]=process.argv.slice(2);
  assert.ok(from&&!extra.length,'Usage: node tools/compare-releases.mjs BASE_REF [CANDIDATE_REF]');
  console.log(compare(release(from),release(to)));
}
