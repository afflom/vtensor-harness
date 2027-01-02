import {read,rows} from './verify.mjs';
import {compare,settle} from './settle.mjs';
import assert from 'node:assert/strict';

export async function report(dir){
  await settle(dir);
  const d=read(dir,'decision'),prefill=read(dir,'prefill');
  assert(!d.gate.eligible);
  const bytes=compare(read(dir,'headers'),read(dir,'binding'));
  const trials=[...rows(dir,'first'),...rows(dir,'reverse')];
  const number=n=>n.toLocaleString('en-US');
  const seconds=ms=>(ms/1000).toFixed(2);
  const total=arm=>Object.values(bytes[arm]).reduce((a,b)=>a+b,0);
  const lines=d.combined.observations.map(({clock,control,candidate},i)=>
    '| '+['Activation','Selection to visible signature','Selection to completed answer','Entire launch through teardown'][i]+
    ' | '+seconds(control)+' | '+seconds(candidate)+' |').join('\n');
  const runs=trials.map((r,i)=>'| '+(i+1)+' | '+r.arm+' | '+[r.chat.activationMs,r.chat.signatureMs,
    r.chat.completionMs,r.wallMs].map(seconds).join(' | ')+' |').join('\n');
  return `# Browser header preparation

**Keep the released loader.** The candidate reduced logical header reads while the observed means for activation and answer delivery increased. The [release decision](decision.json) requires no regression on the confirmation block, the pooled measurements and each omission of an adjacent pair. This result is specific to these sessions, with variable host load. The [offline bundle](../offline/README.md) ships the released app.

## Cost to the user

Mean seconds across four fresh launches per arm, using the local model folder.

| Interval | Released | Candidate |
| --- | ---: | ---: |
${lines}

Per-launch times in seconds. Signature and completion below start at submission. The first visible signature is the requested code, independent of the early assistant placeholder. It is not a measurement of first token latency.

| Launch | Arm | Activation | Signature | Completion | Wall |
| --- | --- | ---: | ---: | ---: | ---: |
${runs}

Each launch uses an empty Chromium profile, local static assets, the real folder picker and the same fresh request. Networking is disabled before file selection. All responses contain the expected expression with zero external or model requests. The app releases its model grant on reload. Per-launch records include pressure counters, cache occupancy and scratch lengths. A preliminary group was excluded before the comparison because its initial control server lacked build.json. Both formal servers include that file. HTTP failures during initial loading or inference invalidate a trial.

[Prism Console](protocol.json) bound the first group, reversed order and required endpoints before confirmation. The [settlement](equivalence.json) binds the observations and [compiled gate](../../tools/column-domain/resolve.mjs). The [placement price](../../tools/column-domain/settle.mjs) accounts for each launch once. Nested user clocks are checked separately.

## Physical and numerical evidence

The [candidate](../../tools/headers/lower.mjs) reads each authenticated source header to its established extent, parses the assembled header once and exposes immutable offsets directly from the split writer. The [typed relation](../obligations/headers.mjs) derives each index from source position, group origin and writer length. A cloned file cannot inherit the index.

A [separate Chromium comparison](headers.json) checked the original header fields, all emitted file header digests and every tensor name and offset. The counter sums the sizes of all requested ArrayBuffers, including repeated parser calls on the same Blob. It measures neither physical disk traffic nor process memory.

| Requested bytes | Released | Candidate |
| --- | ---: | ---: |
| Source headers | ${number(bytes.control.sources)} | ${number(bytes.candidate.sources)} |
| Merged classification and splitting | ${number(bytes.control.merged)} | ${number(bytes.candidate.merged)} |
| Rewritten indices | ${number(bytes.control.indices)} | ${number(bytes.candidate.indices)} |
| Total | ${number(total('control'))} | ${number(total('candidate'))} |

The JavaScript wrapper changed. The numerical worker and WASM digests matched. [Nine continuation cases](lifecycle.json) matched reference scores and token usage. [Source corruption](gap.json) and [loader transfer corruption](damage.json) were refused. The separate [48-position numerical check](prefill.json) recorded ${number(prefill.sourceBytes)} reader bytes, ${number(prefill.counters.transportColumns)} routed columns, ${number(prefill.counters.routeMacs)} multiply-accumulates and ${number(prefill.runtimePeakBytes)} runtime peak bytes. It is a correctness and demand check, excluded from pricing. A local package removes the external checkpoint download. Fresh numerical work remains.

## Reproduction

Use the [prepared Wllama tree](../shell/README.md), matching checkpoint sources for the parser oracle, model folder, and an empty scratch directory. Qualification sends only operation names, edges and digests to Prism Console. Replay is local.

\`\`\`sh
bash tools/headers/qualify.sh "$WLLAMA" "$MODEL_FOLDER" "$WORK"
node tools/headers/settle.mjs prism/headers
\`\`\`
`;
}
if(import.meta.main)process.stdout.write(await report(process.argv[2]));
