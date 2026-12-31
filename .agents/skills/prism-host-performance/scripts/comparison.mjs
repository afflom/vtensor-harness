// Keep paired measurements separate from release snapshots. Derive the
// comparison order from the two authenticated module identities.
import assert from 'node:assert/strict';

function measure(x){
  assert(Number.isFinite(x)&&x>0,'missing measurement');
  return x;
}
function balanced(rows){
  assert(rows.length>0);
  const groups=Object.groupBy(rows,r=>JSON.stringify([r.n,r.g,r.repeats,r.project]));
  for(const group of Object.values(groups)){
    assert.equal(group.filter(r=>r.reverse).length,group.filter(r=>!r.reverse).length,'unbalanced hosts');
  }
}
export function comparison(data,records){
  const {modules,fresh}=data;
  const [control,test]=modules;
  assert.deepEqual(modules,[control,test]);
  assert.notEqual(control,test);
  const sources=modules.map(id=>{
    const matches=records.filter(r=>r.wasmSha256===id);
    assert.equal(matches.length,1,'unresolved module');
    return matches[0];
  });
  assert.equal(sources[0].weights,sources[1].weights);
  const {prefill,generated}=sources[0].runs.prefill.usage;
  const pairs=[];
  for(let i=0;i<fresh.length;i+=modules.length){
    const pair=fresh.slice(i,i+modules.length);
    assert.deepEqual(pair.map(r=>r.wasmSha256).sort(),[...modules].sort());
    const reverse=pair[0].wasmSha256===test;
    if(reverse)pair.reverse();
    const [a,b]=pair;
    for(const r of pair){
      assert.equal(r.usage.cached,0);
      assert.equal(r.usage.prefill,prefill);
      assert.equal(r.usage.generated,generated);
      assert.equal(measure(r.workers),fresh[0].workers);
    }
    pairs.push({reverse,beforeMs:measure(a.elapsedMs),afterMs:measure(b.elapsedMs),
      beforeBytes:measure(a.sourceBytes),afterBytes:measure(b.sourceBytes)});
  }
  balanced(pairs);
  const isolate=rows=>{
    balanced(rows);
    const groups=new Map();
    for(const r of rows){
      assert.equal(typeof r.reverse,'boolean');
      assert.equal(typeof r.project,'boolean');
      assert([1,r.n].includes(r.g));
      const id=[r.project?'project':'replay',r.g===1?'broadcast':'diagonal'].join('.');
      const t=groups.get(id)??{beforeNs:0,afterNs:0,calls:0,lanes:0};
      t.beforeNs+=measure(r.beforeNs);
      t.afterNs+=measure(r.afterNs);
      t.calls+=measure(r.repeats);
      t.lanes+=measure(r.n)**2*r.repeats;
      groups.set(id,t);
    }
    return Object.fromEntries(groups);
  };
  return {chromium:{workers:fresh[0].workers,prefill,generated,pairs},
    linuxRows:isolate(data.linux),wasmRows:isolate(data.wasm)};
}

// Join measured work by exact request and outcome, never by slot, width,
// prompt length or connection order. Digests stay on the local machine.
// Storage activity and nested time are observations, not cache-hit proofs.
export function overlap(teams){
  const paired=[];
  const available=new Set(teams.overlap);
  for(const a of teams.isolated){
    const matches=[...available].filter(b=>a.input===b.input&&a.output===b.output);
    assert.equal(matches.length,1,'missing or ambiguous concurrent demand');
    const [b]=matches;
    available.delete(b);
    const rows=[a,b];
    const sum=k=>rows.map(v=>v.work.reduce((s,x)=>s+x[k],0));
    const [left,right]=rows.map(v=>[v.timings.prompt_n,v.timings.predicted_n]);
    assert.deepEqual(left,right,'changed inference demand');
    assert.equal(typeof a.input,'string');
    assert.equal(typeof a.output,'string');
    const counts=key=>rows.map(r=>{
      const n=r.activity[key];
      assert(Number.isSafeInteger(n)&&n>=0);
      return n;
    });
    const fields=Object.keys(a.work[0]).sort();
    for(const row of rows)for(const w of row.work){
      assert.deepEqual(Object.keys(w).sort(),fields);
      assert(Object.values(w).every(n=>Number.isSafeInteger(n)&&n>=0));
    }
    paired.push({prompt:left[0],generated:left[1],elapsedMs:rows.map(v=>measure(v.elapsedMs)),
      readBytes:counts('readBytes'),majorFaults:counts('majorFaults'),
      intervalsNs:Object.fromEntries(fields.map(k=>[k,sum(k)]))});
  }
  assert(!available.size);
  return {order:['isolated','concurrent'],paired};
}

// A browser-only lowering can retain a WASM identity. Pair on the
// executable worker and compare the matched Linux operations separately.
export function transport(read){
  const {trials,diagnostic}=read('source');
  const ranges=read('ranges'),samples=read('paired'),browser=read('browser');
  const phases=['isolated','overlap'];
  assert.deepEqual(trials.map(t=>t.order),[phases,phases.toReversed()]);
  const a=samples[0].module,b=browser.worker.moduleSha256;
  assert.notEqual(a,b);
  assert.deepEqual(samples.map(s=>s.module),[a,b,b,a]);
  assert.deepEqual(browser.worker,ranges.worker);
  assert.equal(ranges.ordered,diagnostic.initial.ordered);
  const fields=(obj,keys)=>Object.fromEntries(keys.map(key=>{
    assert(Number.isFinite(obj[key])&&obj[key]>=0);
    return [key,obj[key]];
  }));
  const linux=trials.map(({order,measurements})=>{
    assert.deepEqual(measurements.order,['isolated','concurrent']);
    return {runOrder:order,columns:measurements.order,pairs:measurements.paired.map(row=>{
      const result=fields(row,['prompt','generated']);
      for(const key of ['readBytes','majorFaults','elapsedMs']){
        assert.equal(row[key].length,phases.length);
        assert(row[key].every(x=>Number.isFinite(x)&&x>=0));
        result[key]=row[key];
      }
      return result;
    })};
  });
  const sourceDemand=Object.fromEntries(phases.map(phase=>[phase,fields(diagnostic.demand[phase],
    ['requestedBytes','distinctPayloads','distinctBytes','sharedPayloads','sharedBytes'])]));
  const chromium=samples.map(row=>{
    assert.equal(row.usage.cached,0);
    assert.deepEqual(row.usage,browser.runs.prefill.usage);
    assert.equal(row.sourceBytes,ranges.graphBytes);
    assert.equal(row.workers,samples[0].workers);
    return {candidate:row.module===b,...fields(row,['elapsedMs','workers','localMicros','hashMicros',
      'sourceBytes','firstVerifyBytes','firstInstallBytes','transportPeakBytes'])};
  });
  return {linux,sourceDemand,chromium,cover:fields(ranges,['operands','reads','gathers','expertBytes'])};
}

// A host can change with an identical arithmetic image. Pair by the actual
// startup and executable bindings, never by WASM alone. Keep only counters.
export function activation(read){
  const {build}=read('result'),{binding}=read('browser');
  const {pairs,web}=read('scans'),fresh=read('browser-pair');
  const result={linux:[],chromium:[]};
  const expected=pairs[0];
  const baseline=fresh[0];
  assert.notEqual(expected.executableSha256,build.executableSha256);
  assert.notEqual(web[0].startup,binding.modules.startup);
  assert.equal(pairs.length,web.length);
  assert.equal(fresh.length,web.length);
  assert(pairs.length>0&&pairs.length%2===0);
  for(const [i,pair] of pairs.entries()){
    const candidate=pair.executableSha256===build.executableSha256;
    if(!candidate)assert.equal(pair.executableSha256,expected.executableSha256);
    assert.equal(web[i].startup,candidate?binding.modules.startup:web[0].startup);
    assert.equal(pair.weights,build.weights);
    assert.deepEqual(pair.task,expected.task);
    const [first,repeat]=pair.runs;
    assert.equal(first.reused,false);
    assert.equal(first.fulfillment.state,'Settled');
    assert.equal(first.content,expected.runs[0].content);
    assert.deepEqual(first.work,expected.runs[0].work);
    assert.equal(repeat.receiptKappa,first.receiptKappa);
    assert.deepEqual(repeat.work,{prefill:0,generated:0});
    assert(pair.dispatchMs>=pair.readyMs);
    const row=fresh[i];
    assert.equal(row.scores,baseline.scores);
    assert.equal(row.workers,baseline.workers);
    assert.equal(row.usage.cached,0);
    assert.deepEqual(row.usage,baseline.usage);
    assert.equal(row.host===baseline.host,!candidate);
    assert(row.throughResultMs>=row.elapsedMs+row.verifyMs);
    result.linux.push({candidate,readyMs:measure(pair.readyMs),requestMs:measure(first.elapsedMs),
      totalMs:measure(pair.dispatchMs+first.elapsedMs)});
    result.chromium.push({candidate,verifyMs:measure(row.verifyMs),inferenceMs:measure(row.elapsedMs),
      totalMs:measure(row.throughResultMs),sourceBytes:measure(row.sourceBytes)});
  }
  const orders=[];
  for(let i=0;i<result.linux.length;i+=2){
    const [a,b]=result.linux.slice(i,i+2);
    assert.notEqual(a.candidate,b.candidate);
    orders.push({reverse:a.candidate});
  }
  balanced(orders);
  return result;
}
