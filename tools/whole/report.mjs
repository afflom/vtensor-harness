import {read} from '../headers/verify.mjs';
import {stalls} from '../residual/pressure.mjs';
import {evidence} from './evidence.mjs';
import delivery from '../../prism/rounded/delivery.json' with {type:'json'};

const [dir]=process.argv.slice(2),get=k=>read(dir,k);
const seal=await evidence(dir);
const {combined,gate}=get('decision');
const label={activationMs:'Activation',throughSignature:'Selection to signature',
  throughAnswer:'Selection to completed answer',wallMs:'Total wall time'};
const count=n=>n.toLocaleString('en-US');
const seconds=ms=>(ms/1000).toFixed(3);
const rows=get('order').map(key=>{
  const row=get(key),p=stalls(row),c=row.chat;
  return '| '+[key,...[c.activationMs,c.signatureMs,c.completionMs,row.wallMs,p.memory/1000,p.io/1000].map(seconds)].join(' | ')+' |';
});
const means=combined.observations.map(({clock,control,candidate})=>
  '| '+[label[clock],seconds(control),seconds(candidate),seconds(candidate-control)].join(' | ')+' |');
const r=get('prefill'),{counters:c}=r;
const repeat=get('lifecycle').repeat;
console.log(`# Browser placement of complete sources

**${gate.eligible?'Passed the placement comparison.':'Retain the published browser.'}** The [decision](decision.json) compares activation, elapsed time from folder selection to the requested Python expression, elapsed time to completion and total wall time. It checks each launch order and the combined observations. The same browser build ran both representations. The current Pages installation was outside this comparison.

## What changes

The [Prism support compiler](../obligations/whole.mjs) derives the ordered slots from the pinned checkpoint. The [browser grant](../../src/prism/whole-source.mjs) can bind each complete local shard directly. This avoids assembling the [shared image](../volume/README.md) into 32,227 file-backed intervals. The image remains independently usable. Each folder supplies one representation. Mixed, incomplete or ambiguous inputs fail. Unrelated files supply no dependency.

A filename locates a candidate. The original fixed checks and selected expert proofs authorize numerical use. The [independent audit](verified.json) compared ${count(delivery.logicalBytes)} bytes with both SHA-256 digests before the trials. Each browser grant starts fresh. The [gap](gap.json) and [damage](damage.json) probes changed a fixed byte before verification and a loader byte in transit respectively. Both failed as required.

## Fresh offline chats

Four Chromium launches used the built app, empty browser profiles, the normal picker and no network after the app loaded. Each produced the same visible expression. The signature clock starts at submit and requires the requested text. A rendered row can contain status text. All durations are in seconds.

| Launch | Activation | Submit to signature | Submit to completion | Wall | Host memory pressure | Host I/O pressure |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${rows.join('\n')}

| Mean endpoint | Shared image | Whole sources | Whole minus image |
| --- | ---: | ---: | ---: |
${means.join('\n')}

Pressure records the time during each launch when at least one task on the host stalled on memory or I/O, from the Linux pressure stall information counters. It can overlap inference and other activity. These observations cannot isolate the cause of a regression or establish a transferable rate. The decision uses the observed clocks without adjusting them for host load.

## Independent worker diagnostics

The [fresh worker](prefill.json) evaluated ${r.usage.prefill} positions. Reader traffic was ${count(r.sourceBytes)} bytes, with ${count(c.localUniqueBytes)} distinct expert bytes and ${count(c.routeMacs)} logical routed multiply-accumulates across ${count(c.transportColumns)} columns. Runtime and transport peaks were ${count(r.runtimePeakBytes)} and ${count(r.transportPeakBytes)} bytes. These accounting domains may overlap. The provider retired ${count(c.poolRetiredBytes)} bytes cumulatively. Reader requests do not measure physical disk traffic.

All ${Object.keys(get('lifecycle')).length} [continuation cases](lifecycle.json) matched the recorded token usage and sampled scores. Exact repetition took ${repeat.sourceBytes} reader bytes and ${repeat.routeMacs} routed multiply-accumulates. This separate probe does not measure the timed UI prompts.

## Reproduction

Run \`bash tools/whole/qualify.sh PREPARED_WLLAMA OFFLINE_BUNDLE SHARD_FOLDER EMPTY_WORK_DIR\`. The input folder contains the pinned files with their original names. The offline bundle remains unchanged. Run \`node tools/whole/evidence.mjs prism/whole\` to replay the stored [protocol](protocol.json), [comparison](equivalence.json) and [numerical checks](evidence.json). Prism Console binds the operation graph and commitments. The browser measurements establish observed performance.

Evidence seal \`${seal}\`.`);
