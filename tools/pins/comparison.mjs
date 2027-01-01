// All values come from the timed workers. Durations inside materialization
// can overlap other work and are never added to elapsed or wall time.
import assert from 'node:assert/strict';

const seconds=ms=>(ms/1000).toFixed(2)+' s';
const count=n=>n.toLocaleString('en-US');
const mean=(rows,value)=>rows.reduce((sum,r)=>sum+value(r),0)/rows.length;
const table=(label,r)=>'| '+[label,...['readyMs','elapsedMs','wallMs'].map(k=>seconds(r[k]))].join(' | ')+' |';

export function comparison(pairs,browser){
  const isCurrent=p=>p.worker.workerSha256===browser.worker.workerSha256;
  const current=pairs.filter(isCurrent),previous=pairs.filter(p=>!isCurrent(p));
  assert(current.length&&current.length===previous.length);
  const first=pairs[0];
  const measured=(label,rows)=>{
    const times=rows.map(r=>r.elapsedMs);
    return '| '+[label,seconds(Math.min(...times)),seconds(Math.max(...times)),
      seconds(mean(rows,r=>r.localMicros)/1000),seconds(mean(rows,r=>r.hashMicros)/1000)].join(' | ')+' |';
  };
  for(const p of pairs){
    for(const k of ['sourceBytes','rowProofReads','workers','transportPeakBytes','leafReads'])
      assert.equal(p[k],first[k],k);
  }
  const average=rows=>Object.fromEntries(['readyMs','elapsedMs','wallMs'].map(k=>[k,mean(rows,r=>r[k])]));
  const now=average(current),then=average(previous);
  const change=100*(now.elapsedMs-then.elapsedMs)/then.elapsedMs;
  const wins=current.filter((r,i)=>r.elapsedMs<previous[i].elapsedMs).length;
  const lead=current.filter((r,i)=>r.localMicros<previous[i].localMicros).length;
  const positions=first.usage.prefill;
  const deliveries=first.traffic.expertReplies;
  const scratch=first.verificationBytes-previous[0].verificationBytes;
  const peerBytes=mean(current,r=>r.pins.proofBytes);
  const transfers=mean(current,r=>r.pins.proofTransfers);
  assert.deepEqual(previous[0].traffic,first.traffic);
  for(const r of current)assert.deepEqual(r.traffic,first.traffic);
  for(const r of previous)assert.deepEqual(r.traffic,previous[0].traffic);
  const copy=mean(current,r=>r.pins.operandPlaceMicros)/1000;
  const early=first.sourceBytes-first.rowProofReads;
  return [
    '# Browser comparison','',
    'Each fresh worker evaluated '+positions+' uncached positions and generated '+first.usage.generated+
      ' token. Each adjacent pair contains both workers. The second sequence reverses the starting worker.','',
    '| Run | Ready | Inference | Launch through delivery |',
    '| --- | ---: | ---: | ---: |',
    ...pairs.map((r,i)=>table((i+1)+' · '+(isCurrent(r)?'Concurrent verification':'Previous'),r)),
    table('Mean · Concurrent verification',now),table('Mean · Previous',then),'',
    'Mean inference time changed by '+change.toFixed(1)+'%. Concurrent verification finished inference sooner in '+
      wins+' of '+current.length+' pairs. These local Chromium measurements include host contention and exclude online model discovery and download.','',
    '| Worker | Shortest inference | Longest inference | Mean materialization | Mean summed hash time |',
    '| --- | ---: | ---: | ---: | ---: |',
    measured('Concurrent verification',current),measured('Previous',previous),'',
    'Weight materialization finished sooner in '+lead+' of '+current.length+' pairs. The final pair took '+
      seconds(current.at(-1).elapsedMs)+' for candidate inference and '+seconds(previous.at(-1).elapsedMs)+
      ' for the previous worker. Host load varied across trials.','',
    'Materialization includes reading, verification, transfers, waiting and placement. Hash time sums measured durations on individual lanes. They can overlap and cannot be added to elapsed time.','',
    'The candidate reserved '+count(scratch)+' extra bytes of verifier linear memory. The number of additional verifier instances created per trial was '+
      current.map(r=>r.pins.proofLanes).join(', ')+'. Of '+count(first.pins.proofJobs)+' fresh checks, an average of '+count(transfers)+
      ' used another lane, transferring ownership of '+count(peerBytes)+' bytes each way. This is logical buffer volume. Browser engine memory and internal copies were not measured.','',
    'Both workers received '+count(deliveries)+' page replies to expert selections and '+count(first.traffic.tableBytes)+
      ' packed catalog bytes per run. The page checked the ordered confirmations.','',
    'All runs used '+first.workers+' numerical workers, read '+count(first.sourceBytes)+' source bytes and disclosed at most '+
      count(first.transportPeakBytes)+' transport bytes at once. The candidate placed '+count(early)+
      ' expert bytes before the joins. Indexed row reads accounted for '+count(first.rowProofReads)+' source bytes.','',
    'Copies into the pool averaged '+seconds(copy)+' per candidate run, including row placement. Both builds include expert placement in materialization time. The measurements do not establish peak browser process memory.','',
    '[Run data](pairs.json) · [Control revision and graph](control.json) · [Ownership](README.md)',''
  ].join('\n');
}
