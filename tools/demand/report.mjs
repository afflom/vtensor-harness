// A mapped source range, a content identity, a physical disk read and a
// browser Blob operation are different observables. Never convert among
// them without an independent witness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {inventory,mappings} from './mappings.mjs';
import {checkTeams} from '../workspace/admission.mjs';
import {overlap} from '../../.agents/skills/prism-host-performance/scripts/comparison.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import release from '../../prism/lanes/result.json' with {type:'json'};
import reference from '../../prism/lanes/browser.json' with {type:'json'};

const {extents,widths}=inventory();
const ids=seq=>seq.map(i=>extents[i].id);
const bytes=items=>items.reduce((n,k)=>n+widths[k],0);
const sum=(records,key)=>records.reduce((v,p)=>v+p[key],0);
const phases=['isolated','overlap'];
export function verifyTrial(trial){
  for(const key of ['weights','runtime','checkpointKappa','modelKappa','maximum'])
    assert.equal(trial[key],release.teams[key]);
  assert.deepEqual([...trial.order].sort(),phases);
  checkTeams(trial);
  const normalized=overlap(trial);
  const projection=[];
  for(const phase of phases){
    assert.equal(trial[phase].length,release.teams[phase].length);
    for(const [i,row] of trial[phase].entries()){
      const control=release.teams[phase][i];
      for(const key of ['input','output','graphs'])assert.equal(row[key],control[key]);
      assert.equal(row.projections.length,row.graphs);
      assert(Number.isSafeInteger(row.owner)&&row.owner>=0);
      const counts=row.projections.map(p=>p.counts);
      const volumes=row.projections.map(p=>p.volume);
      for(const p of counts)assert.equal(p.references,p.prefetches+p.hits);
      projection.push({phase,prompt:row.timings.prompt_n,owner:row.owner,
        references:sum(counts,'references'),prefetches:sum(counts,'prefetches'),
        hits:sum(counts,'hits'),sourceBytes:sum(volumes,'encodedBytes')+sum(volumes,'quoteBytes'),
        borrowedBytes:sum(volumes,'borrowedSourceBytes')});
    }
  }
  return {order:trial.order,projection,measurements:normalized};
}

function bytesMatch(stream,graphs){
  let start=0;
  for(const {counts,volume} of graphs){
    const stop=start+counts.prefetches;
    if(stop>stream.length||bytes(ids(stream.slice(start,stop)))!==volume.encodedBytes+volume.quoteBytes)return false;
    start=stop;
  }
  return stream.length===start;
}

// Match by the whole sequence of graph boundaries. There is no assumed
// relationship between mapping order and request arrival.
export function attribute(trial,streams){
  const rows=trial.order.flatMap(phase=>trial[phase]);
  const owners=Map.groupBy(rows,r=>r.owner);
  const pending=new Set(streams);
  const slices=new Map();
  for(const group of owners.values()){
    const graphs=group.flatMap(r=>r.projections);
    const matches=streams.filter(s=>bytesMatch(s,graphs));
    assert.equal(matches.length,1,'unresolved or ambiguous ownership');
    const [stream]=matches;
    assert(pending.delete(stream));
    let start=0;
    for(const g of graphs){
      const stop=start+g.counts.prefetches;
      slices.set(g,stream.slice(start,stop));
      start=stop;
    }
  }
  assert.equal(pending.size,0);
  return slices;
}

export function footprint(rows){
  const unique=new Set(),shared=new Set();
  let total=0;
  for(const seq of rows){
    total+=bytes(seq);
    for(const key of new Set(seq)){
      if(unique.has(key))shared.add(key);
      unique.add(key);
    }
  }
  return {requestedBytes:total,distinctPayloads:unique.size,distinctBytes:bytes([...unique]),
    sharedPayloads:shared.size,sharedBytes:bytes([...shared])};
}

export function analyze(trial,streams,browser){
  const {projection}=verifyTrial(trial);
  const resolved=attribute(trial,streams);
  const fresh=trial[trial.order[0]].filter(r=>r.timings.prompt_n===browser.usage.prefill);
  assert.equal(fresh.length,1);
  const first=fresh[0].projections[0];
  assert.equal(first.counts.hits,0,'source evidence cannot establish a resident identity');
  const sequence=ids(resolved.get(first));
  assert.deepEqual(sequence,browser.groups.flat(),'different ordered demand');
  assert.equal(browser.weights,release.build.weights);
  assert.equal(browser.wasmSha256,reference.wasmSha256);
  assert.deepEqual(browser.scores,reference.runs.prefill.scores);
  assert.deepEqual(browser.usage,reference.runs.prefill.usage);
  assert.equal(bytes(sequence),browser.costs.firstVerifyBytes);
  assert.equal(bytes(sequence),browser.costs.firstReadBytes);
  const demand=Object.fromEntries(phases.map(phase=>[phase,footprint(trial[phase].map(
    row=>row.projections.flatMap(g=>ids(resolved.get(g)))))]));
  return {projection,demand,initial:{operands:sequence.length,ordered:identity(sequence),
    expertBytes:bytes(sequence),graphBytes:browser.costs.sourceBytes,gathers:browser.groups.length,
    groups:identity(browser.groups)},boundaries:identity([...resolved.values()])};
}
if(import.meta.main){
  const [dir,page,out]=process.argv.slice(2);
  const read=name=>JSON.parse(readFileSync(join(dir,name+'.json')));
  const trials=phases.map(p=>verifyTrial(read(p)));
  assert.deepEqual(trials.map(t=>t.order[0]),phases);
  const diagnostic=analyze(read('trace'),mappings(readFileSync(join(dir,'hints.log'),'utf8'),Number(page)),read('browser'));
  writeRecord(out,{trials,diagnostic});
  console.log(diagnostic.demand);
}
