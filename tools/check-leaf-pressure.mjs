// Keep the same provider across turns. The stress budget equals the encoded
// expert traffic of a single decode from the measured browser trace.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json } from 'node:stream/consumers';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { createLaunch, runServer } from '../src/host/llama-server.mjs';
import { unpackRuntime } from '../src/native/bundle.mjs';
import { product } from '../src/prism/qwen.mjs';
import { filenames } from './probe-browser.mjs';
import fixture from '../prism/representation-comparison.json' with { type: 'json' };
import reference from '../prism/leaf-inference.json' with { type: 'json' };

const info = JSON.parse(execFileSync(resolve('.local', product.id), ['--verify'], { encoding: 'utf8' }));
assert.equal(info.weights, reference.weights);
assert.equal(info.modelKappa, reference.modelKappa);
const pack = readFileSync('.local/build/sea/host.uorc.gz');
const { messages: initial, stream_options, ...options } = reference.request;
const request = { ...options, stream: false, cache_prompt: true };
const prompts = [
  'PostgreSQL table events(user_id bigint, created_at timestamp, event_type text) records visits for our site. Return one SQL SELECT counting visits by user_id for rows where event_type is visit. Sort by count descending, then user_id ascending. Only SQL, one line, no Markdown.',
  'Keep the same ordering, but include only users with more than one visit. Only SQL, one line, no Markdown.',
];
const grantBytes = fixture.routed.expertBytesPerDecode;
const trials = [];
for (const arm of ['control', 'leaves', 'leaves', 'control']) {
  const runtime = await unpackRuntime(pack, info.runtime);
  const sdk = createTelemetry();
  const turns = [];
  let leaves;
  try {
    const config = createLaunch({ runtime, model: filenames[0], alias: product.id });
    if (arm === 'leaves') {
      config.env.GGML_BACKEND_PATH = resolve('.local/leaves/provider/release/libvtensor_backend.so');
      config.env.TRIAL_GRANT_BYTES = String(grantBytes);
    }
    const backend = kappa(readFileSync(config.env.GGML_BACKEND_PATH));
    assert.equal(backend, reference.trials.find(t => t.arm === arm).backend);
    await runServer(config, {
      signal: new AbortController().signal,
      sdk: {
        ...sdk,
        providerCosts(row, activation) {
          if (row.projections !== undefined) leaves = row;
          else sdk.providerCosts(row, activation);
        },
      },
      async onReady({ send, waitIdle, signal }) {
        const messages = [];
        for (const [i, content] of prompts.entries()) {
          messages.push({ role: 'user', content });
          const start = performance.now();
          const response = await send('/v1/chat/completions', { ...request, messages }, signal);
          const result = await json(response);
          const totalMs = performance.now() - start;
          assert.equal(response.statusCode, 200, JSON.stringify(result.error));
          await waitIdle();
          const { message, logprobs, finish_reason } = result.choices[0];
          const answer = message.content;
          assert.equal(finish_reason, 'stop');
          assert.ok(answer.length && result.timings.predicted_n > 0);
          const scores = logprobs.content;
          assert.equal(scores.map(s => s.token).join(''), answer);
          assert.ok(scores.every(s => s.top_logprobs.length === request.top_logprobs));
          const scoreKappa = kappa(Buffer.from(JSON.stringify(scores)));
          if (trials.length) {
            assert.equal(answer, trials[0].turns[i].answer);
            assert.equal(scoreKappa, trials[0].turns[i].scoreKappa);
          }
          if (arm === 'leaves') {
            assert.equal(leaves.grantBytes, grantBytes);
            assert.ok(leaves.peakPayloadBytes <= grantBytes);
          }
          messages.push({ role: 'assistant', content: answer });
          const turn = { answer, scoreKappa, totalMs, timings: result.timings, leaves };
          turns.push(turn);
          console.error(JSON.stringify({ arm, ...turn }));
        }
      },
    });
    trials.push({ arm, backend, turns });
  } finally {
    await sdk.shutdown();
    await rm(runtime, { recursive: true, force: true });
  }
}
const driver = kappa(readFileSync(new URL(import.meta.url)));
const comparison = kappa(readFileSync('prism/leaf-inference.json'));
console.log(JSON.stringify({ driver, comparison, request, prompts, grantBytes, trials }, null, 2));
