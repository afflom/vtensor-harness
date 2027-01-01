import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {readinessEvidence} from '../.agents/skills/prism-host-performance/scripts/review.mjs';

test('peer review separates activation and inference without exporting model or request identities',async()=>{
  const data=await readinessEvidence(path=>JSON.parse(readFileSync(path)));
  assert(!JSON.stringify(data).includes('blake3:'));
  assert(data.loader.every(x=>x.reduced>0&&x.currentBytes<x.priorBytes));
  assert(data.segments.every(t=>t.verifyMs<=t.readyMs&&t.sourceBytes>0));
  assert(data.segments[0].rowProofBytes+data.segments[0].verifiedBytes<data.segments[1].verifiedBytes);
  assert.equal(data.inference.repeat.sourceBytes,0);
  assert(data.inference.prefill.sourceBytes>0);
  for(const trial of data.linux)assert.deepEqual(Object.keys(trial),
    ['target','elapsedMs','storage','rchar','initialBytes','finalBytes']);
});
