// Summarize aggregate Linux process counters. Sample identity is the
// sequential trial, never the physical process id or an individual tensor.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import pressure from '../prism/leaf-pressure.json' with { type: 'json' };

const samples = new Map();
for (const line of readFileSync(0,'utf8').trim().split('\n')) {
  const row = JSON.parse(line);
  if (!samples.has(row.process)) samples.set(row.process, []);
  assert.equal(row.process, Array.from(samples.keys()).at(-1), 'overlapping servers');
  const entries = samples.get(row.process);
  assert.ok(Number.isFinite(row.at) && (!entries.length || row.at > entries.at(-1).at));
  for (const field of ['readBytes','faults','minor','cpuTicks','rss']) {
    assert.ok(Number.isSafeInteger(row[field]) && row[field] >= 0);
    if (field !== 'rss' && entries.length) assert.ok(row[field] >= entries.at(-1)[field]);
  }
  entries.push(row);
}
assert.equal(samples.size, pressure.trials.length);
const trials = Array.from(samples.values(), (rows, i) => {
  const { arm, backend } = pressure.trials[i];
  const last = rows.at(-1);
  return {
    arm, backend, samples: rows.length, sampledSeconds: last.at - rows[0].at,
    lastReadBytes: last.readBytes, lastMajorFaults: last.faults, lastMinorFaults: last.minor,
    maxObservedRssBytes: rows.reduce((peak,r) => Math.max(peak,r.rss),0),
  };
});
console.log(JSON.stringify({
  pressure: kappa(readFileSync(new URL('../prism/leaf-pressure.json', import.meta.url))),
  trials,
}, null, 2));
