// Compare committed observations. This never starts a model or executes code from a tag.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';

function release(ref){
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
  const commit=ref&&git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
  const read=path=>JSON.parse(commit?git('show',commit+':'+path):readFileSync(path));
  const {version}=read('package.json');
  assert.ok(version&&!/[|\r\n]/.test(version));
  return {version,model:read('prism/harness-model.json').modelKappa,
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
  return ['| Observation | v'+before.version+' | v'+after.version+' |',
    '| --- | ---: | ---: |',...rows,'',
    'Single runs on a shared host. Inputs had no cached prompt positions. Host load, resident weights and previous requests can differ. Chromium used local checkpoint files. Timings do not establish a speedup or regression.',
    ...(skipped.length?['','Omitted because the workload or result changed — '+skipped.join(', ')+'.']:[])].join('\n');
}

if(import.meta.main){
  const [from,to,...extra]=process.argv.slice(2);
  assert.ok(from&&!extra.length,'Usage: node tools/compare-releases.mjs BASE_REF [CANDIDATE_REF]');
  console.log(compare(release(from),release(to)));
}
