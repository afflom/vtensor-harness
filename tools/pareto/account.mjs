import assert from 'node:assert/strict';
import {quotes} from '../strip/account.mjs';
import reference from '../../prism/strip/rows.json' with {type:'json'};
import {resolve} from './frontier.mjs';

// Same immutable leaf, coordinates, pitch, visit order and output bits.
// Recover the live row ABI by symbol, never by linked table index.
export function linked(trial,control,candidate){
  const {programs,incumbent,frontier:f}=resolve();
  assert.equal(control,f.module);
  const providers=[control,candidate].map(module=>({module}));
  const observations=reference.observations.map(({times,...r})=>r);
  const suffixes=[...new Set(observations.map(r=>r.suffix))];
  const symbols=names=>names.flatMap(op=>suffixes.map(s=>'prism_'+(op===incumbent?'iq3':op)+'_'+s)).sort();
  const [before,after]=trial.providers;
  assert.equal(before.grantBytes,f.originalBytes);
  assert.equal(after.grantBytes,f.grantBytes);
  assert.deepEqual(Object.keys(before.stats).sort(),symbols(Object.keys(f.needs)));
  assert.deepEqual(Object.keys(after.stats).sort(),symbols(programs));
  for(const op of Object.keys(after.stats))assert.deepEqual(after.stats[op],before.stats[op]);
  const clocks=quotes({providers,observations},trial,programs);
  const scores=observations.reduce((n,o)=>n+o.rows*o.columns,0);
  return {scores,shapes:observations.length,clocks};
}

// Conservation over one admitted request. Keep transport and numerical work
// separate. Overlapping worker service intervals are never added to latency.
export function physical(r){
  const {pins:p}=r;
  const demand=r.firstVisitBytes+r.withinVisitBytes+r.crossVisitBytes;
  const resident=r.firstResidentBytes+r.withinResidentBytes+r.crossResidentBytes;
  const reads=r.sourceBytes-r.otherSourceBytes-r.rowProofReads;
  const first=r.firstReadBytes,restored=r.withinReadBytes+r.crossReadBytes;
  assert.equal(reads,first+restored);
  assert.equal(reads+resident,demand);
  assert.equal(p.operandPinnedBytes,p.operandDrainedBytes);
  assert.equal(p.operandAcquires,p.operandPins+p.operandShares);
  assert.equal(p.issuedBytes,p.joinedBytes+p.withdrawnBytes);
  assert.equal(p.operandPins,p.operandDrains);
  assert.equal(p.operandReservedBytes,p.operandPlacedBytes);
  assert.equal(p.operandCommittedBytes,p.operandReservedBytes);
  assert(p.transportColumns>=p.transportProducts);
  assert(p.routeMacs>=p.routeCoefficients);
  return {module:r.module,demand,reads,first,restored,resident,proof:r.rowProofReads,other:r.otherSourceBytes,
    preissued:p.issuedBytes,joined:p.joinedBytes,placed:p.operandPlacedBytes,
    pinnedBytes:p.operandPinnedBytes,pins:p.operandPins,shared:p.operandShares,
    columns:p.transportColumns,products:p.transportProducts,
    additionalColumns:p.transportColumns-p.transportProducts,
    columnMacs:p.routeMacs,coefficients:p.routeCoefficients,
    peakRuntime:r.runtimePeakBytes,peakTransport:r.transportPeakBytes,capacity:r.poolCapacityBytes,
    requestMs:r.wallMs,executionMs:r.elapsedMs,transportWaitUs:p.transportWaitMicros,
    placementUs:p.operandPlaceMicros,hashUs:r.hashMicros};
}
