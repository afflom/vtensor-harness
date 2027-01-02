// Resolve the cut between transport and numerical placement without
// charging a single byte twice. An address may pass through several stages.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {account} from './observe.mjs';

export function cut(row,candidate){
  const {pins:p}=row;
  const {direct,returned,placed,ownerUs,peerUs}=account(p,candidate);
  const ahead=p.joinedBytes,advancePeer=p.concurrentProofBytes;
  const demand=p.openedBytes-ahead,demandPeer=p.demandProofBytes;
  const read={advancePeer,advanceOwner:ahead-advancePeer,demandPeer,demandOwner:demand-demandPeer};
  const placement={direct,returned,ownerRead:read.advanceOwner+read.demandOwner};
  for(const balance of [read,placement]){
    for(const n of Object.values(balance))assert(Number.isSafeInteger(n)&&n>=0);
    assert.equal(Object.values(balance).reduce((s,n)=>s+n,0),row.localBytes);
  }
  assert.equal(row.localBytes,p.operandEarlyBytes);
  assert(placed>=row.localBytes);
  return {
    ...read,...placement,otherPlacement:placed-row.localBytes,
    earlyDirect:candidate?p.advanceBytes:0,lateDirect:candidate?p.demandProofBytes:0,
    earlyCopyUs:candidate?p.advanceMicros:0,reclaimed:candidate?p.reclaimedBytes:0,
    ownerUs,peerUs,hashUs:row.hashMicros,waitUs:p.transportWaitMicros,
    readerBytes:row.sourceBytes,restoredBytes:row.withinReadBytes+row.crossReadBytes,
    inputColumns:p.transportColumns,coefficientPositions:p.routeCoefficients,
    logicalMacs:p.routeMacs,shares:p.operandShares,
    runtimePeakBytes:row.runtimePeakBytes,transportPeakBytes:row.transportPeakBytes,
    elapsedMs:row.elapsedMs,wallMs:row.wallMs,loadBefore:row.before.load[0],loadAfter:row.after.load[0]
  };
}

export function report(dir,decision){
  const result={};
  for(const workload of ['generation','prefill']){
    const rows=['forward','mirror'].flatMap(order=>readFileSync(join(dir,order+'-'+workload+'.jsonl'),'utf8')
      .trim().split('\n').map(line=>JSON.parse(line)));
    result[workload]={};
    for(const arm of ['control','candidate']){
      const samples=rows.filter(r=>r.worker.workerSha256===decision[arm]).map(r=>cut(r,arm==='candidate'));
      const summary={};
      for(const field of Object.keys(samples[0])){
        const values=samples.map(s=>s[field]);
        assert(values.every(x=>Number.isFinite(x)&&x>=0),field);
        summary[field]={min:Math.min(...values),mean:values.reduce((a,b)=>a+b)/values.length,max:Math.max(...values)};
      }
      result[workload][arm]={count:samples.length,...summary};
    }
  }
  return result;
}
if(import.meta.main){
  const dir=process.argv[2];
  console.log(JSON.stringify(report(dir,JSON.parse(readFileSync(join(dir,'selection.json')))),null,2));
}
