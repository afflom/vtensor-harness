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
  for(const p of pairs){
    for(const k of ['sourceBytes','rowProofReads','workers','transportPeakBytes','leafReads'])
      assert.equal(p[k],first[k],k);
  }
  const average=rows=>Object.fromEntries(['readyMs','elapsedMs','wallMs'].map(k=>[k,mean(rows,r=>r[k])]));
  const now=average(current),then=average(previous);
  const change=100*(now.elapsedMs-then.elapsedMs)/then.elapsedMs;
  const wins=current.filter((r,i)=>r.elapsedMs<previous[i].elapsedMs).length;
  const positions=first.usage.prefill;
  const copy=mean(current,r=>r.pins.operandPlaceMicros)/1000;
  const early=first.sourceBytes-first.rowProofReads;
  return [
    '# Browser comparison','',
    'Each fresh worker evaluated '+positions+' uncached positions and generated '+first.usage.generated+
      ' token. Each adjacent pair contains both workers. The second sequence reverses the starting worker.','',
    '| Run | Ready | Inference | Launch through delivery |',
    '| --- | ---: | ---: | ---: |',
    ...pairs.map((r,i)=>table((i+1)+' · '+(isCurrent(r)?'Early placement':'Previous'),r)),
    table('Mean · Early placement',now),table('Mean · Previous',then),'',
    'Mean inference time changed by '+change.toFixed(1)+'%. Early placement finished inference sooner in '+
      wins+' of '+current.length+' pairs. These local Chromium measurements include host contention and exclude online model discovery and download.','',
    'All runs used '+first.workers+' workers, read '+count(first.sourceBytes)+' source bytes and disclosed at most '+
      count(first.transportPeakBytes)+' transport bytes at once. The candidate placed '+count(early)+
      ' expert bytes before the joins. Indexed row reads accounted for '+count(first.rowProofReads)+' source bytes.','',
    'Copies into the pool averaged '+seconds(copy)+' per candidate run, including row placement. The expert portion is included in the candidate’s materialization timer. The previous timer excluded it. The measurements do not establish peak browser process memory.','',
    '[Run data](pairs.json) · [Control revision and graph](control.json) · [Ownership](README.md)',''
  ].join('\n');
}
