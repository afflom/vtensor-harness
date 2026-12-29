// Compare committed observations. This never starts a model or executes code from a tag.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {identity} from '../src/prism/intent.mjs';
import {existsSync,readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';

function release(ref,reference){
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
  const teams=exists('prism/teams.json')?read('prism/teams.json'):undefined;
  const worker=exists('prism/worker-restart.json')?read('prism/worker-restart.json'):undefined;
  const prefill=exists('prism/prefill.json')?read('prism/prefill.json'):undefined;
  // A newer fixture can measure an earlier release. Bind the control to
  // the actual earlier bundle before displaying any retrospective result.
  if(prefill&&reference&&!reference.prefill&&/^\d+\.\d+\.\d+$/.test(reference.version)){
    const path='prism/prefill-v'+reference.version+'.json';
    if(exists(path))reference.prefill=read(path);
  }
  const proposals=exists('prism/tool-sharing.json')?read('prism/tool-sharing.json'):undefined;
  return {version,graphs,teams,worker,prefill,proposals,model:read('prism/harness-model.json').modelKappa,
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
  // Overlap is a property of the whole admitted group. Do not compare a
  // single member if its competitors, thread grant or output changed.
  function cohort({teams,trial,model}){
    if(!teams)return;
    assert.equal(teams.modelKappa,model);
    assert.equal(teams.weights,trial.weights);
    assert.ok(teams.maximum>0&&teams.overlap.length>1);
    assert.equal(teams.overlap.length,teams.isolated.length);
    assert.ok(teams.snapshots.some(group=>group.length===teams.overlap.length&&group.every(n=>n>0)));
    return {maximum:teams.maximum,requests:teams.overlap.map((task,i)=>{
      const control=teams.isolated[i];
      assert.ok(same(task,control,['input','output']));
      assert.ok(same(task.timings,control.timings,['prompt_n','predicted_n']));
      for(const run of [task,control]){
        assert.equal(run.timings.cache_n,0);
        assert.ok(run.elapsedMs>0&&Number.isFinite(run.elapsedMs));
      }
      return [task.input,task.output,task.timings.prompt_n,task.timings.predicted_n];
    })};
  }
  const leftGroup=cohort(before),rightGroup=cohort(after);
  if(leftGroup&&rightGroup&&isDeepStrictEqual(leftGroup,rightGroup)){
    if(isDeepStrictEqual(before.teams,after.teams))skipped.push('unchanged concurrency evidence');
    else for(const [i,[,,inputs,outputs]] of leftGroup.requests.entries()){
      for(const kind of ['isolated','overlap']){
        const x=before.teams[kind][i],y=after.teams[kind][i];
        const name=kind+' request '+(i+1)+' ('+inputs+' input, '+outputs+' output)';
        row(name+' elapsed (s)',x.elapsedMs/1000,y.elapsedMs/1000,2);
        row(name+' generation (tokens/s)',x.timings.predicted_per_second,y.timings.predicted_per_second,3);
      }
    }
  }else if(leftGroup||rightGroup)skipped.push('concurrency cohort');
  const concurrent=rows.splice(0);
  // A retrospective pair is comparable only for the two measured application
  // identities. A subscriber's logical token bill is not another evaluation.
  if(after.proposals?.control?.modelKappa===before.model&&
     after.proposals.candidate?.modelKappa===after.model){
    const {control,candidate}=after.proposals;
    for(const [run,release] of [[control,before],[candidate,after]]){
      assert.equal(run.weights,release.trial.weights);
      assert.equal(run.replay,false);
      assert.equal(run.independentCalls,true);
      assert.equal(run.crossedCallStatus,400);
      assert.ok(run.overlap.sequences>0&&run.overlap.queued===0);
      assert.equal(run.observations.length,control.observations.length);
      assert.ok(run.proposalsMs>0&&run.roundTripMs>=run.proposalsMs);
      for(const [i,obs] of run.observations.entries()){
        const ref=control.observations[i];
        assert.ok(same(obs,ref,['items','answer','fresh','cached','generated']));
        if(obs.items.includes('function_call'))assert.equal(obs.cached,0);
      }
    }
    row('Concurrent numerical sequences',control.overlap.sequences,candidate.overlap.sequences,0);
    row('Both independent proposals (s)',control.proposalsMs/1000,candidate.proposalsMs/1000,2);
    row('Through one verified client result (s)',control.roundTripMs/1000,candidate.roundTripMs/1000,2);
  }
  const proposals=rows.splice(0);
  // Cached prefix positions, incremental worker time and snapshot transfer
  // are separate quantities. Never label this diagnostic as fresh latency.
  function fork({prefill:p,model,worker,trial}){
    if(!p)return;
    assert.equal(p.modelKappa,model);
    assert.equal(p.weights,trial.weights);
    assert.equal(p.runtime,worker.runtime);
    assert.equal(worker.modelKappa,model);
    assert.equal(p.save.n_written,p.restore.n_read);
    assert.equal(p.save.branch_bytes,p.restore.branch_bytes);
    assert.equal(p.original.cached,0);
    assert.equal(p.control.cached,0);
    assert.ok(p.boundary>0&&p.boundary<p.original.fresh);
    for(const run of [p.divergent,p.resumed]){
      assert.equal(run.scores,p.control.scores);
      assert.equal(run.fresh+run.cached,p.control.fresh);
      assert.ok(run.cached>=0&&run.fresh>0);
    }
    return [p.boundary,p.original.fresh,p.original.scores,p.control.fresh,p.control.scores];
  }
  const x=before.prefill,y=after.prefill;
  if(x&&y){
    if(!isDeepStrictEqual(fork(before),fork(after)))skipped.push('tool prefill fixture');
    else if(!isDeepStrictEqual(x,y)){
      for(const [k,label] of [['original','Initial'],['divergent','Changed turn'],['resumed','After restart'],['control','Cache disabled']]){
        row(label+' prefill (s)',x[k].ms/1000,y[k].ms/1000,2);
        row(label+' evaluated positions',x[k].fresh,y[k].fresh,0);
      }
      row('Additional branch bytes',x.save.branch_bytes,y.save.branch_bytes,0);
    }
  }
  const branches=rows.splice(0);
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
    ...(proposals.length?['',...header('Concurrent function requests'),...proposals,'',
      'Both clients received independent call IDs. The client tested a crossed result, then returned one local UTF-8 byte count. The follow-up reused prompt state.']:[]),
    ...(branches.length?['',...header('Tool template fixture'),...branches,'',
      'One output token per run. The test aligns a batch to the user turn. Worker prefill excludes service startup and slot file transfer.']:[]),
    ...(concurrent.length?['',...header('Linux concurrency'),...concurrent,'',
      'Every input and ranked output matched in both schedules. Individual elapsed times include admission. The requests overlap, so their durations cannot be added to obtain wall time.']:[]),
    ...(skipped.length?['','Omitted unmatched or unchanged observations for '+skipped.join(', ')+'.']:[]),
    ...(rows.length?['',...header('Separate graph checks'),...rows,'',
      'Identical numerical receipts and measurement scope. Elapsed time includes comparison and excludes initial authentication and reference generation. Placement is part of elapsed time. These checks do not measure chat latency.']:[]),
    ...(carried.length?['','Identical existing measurements omitted for '+carried.join(', ')+'.']:[]),
    ...(unmatched.length?['','No matching pair of graph receipts and scopes for '+unmatched.join(', ')+'.']:[])].join('\n');
}

if(import.meta.main){
  const [from,to,...extra]=process.argv.slice(2);
  assert.ok(from&&!extra.length,'Usage: node tools/compare-releases.mjs BASE_REF [CANDIDATE_REF]');
  const baseline=release(from);
  console.log(compare(baseline,release(to,baseline)));
}
