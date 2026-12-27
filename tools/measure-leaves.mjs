// Start a fresh private Unix socket and a fresh provider for each arm.
// Only the backend binary changes. No instrumented copy is installed.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { createLaunch, runServer } from '../src/host/llama-server.mjs';
import { unpackRuntime } from '../src/native/bundle.mjs';
import { product } from '../src/prism/qwen.mjs';
import { filenames } from './probe-browser.mjs';
import fixture from '../prism/representation-comparison.json' with { type: 'json' };

const info = JSON.parse(
  execFileSync(resolve('.local', product.id), ['--verify'], { encoding: 'utf8' }),
);
assert.equal(info.weights, product.root);
// --verify admits both checkpoint shards by their UOR identities.
const pack = readFileSync('.local/build/sea/host.uorc.gz');
const candidate = resolve('.local/leaves/provider/release/libvtensor_backend.so');
const digest = (file) => kappa(readFileSync(file));
const request = { ...fixture.request, logprobs: true, top_logprobs: 5 };
const trials = [];
const report = {
  weights: info.weights,
  modelKappa: info.modelKappa,
  request,
  admission: digest('prism/products/admission.rs'),
  program: digest('prism/products/disclosed.rs'),
  symbols: digest('prism/products/symbols.rs'),
  kernel: digest('tools/leaf-x86.rs'),
  adapter: digest('tools/leaf-provider.rs'),
  driver: digest('tools/measure-leaves.mjs'),
  stage: digest('tools/stage-leaves.mjs'),
  catalog: digest('prism/experts.json'),
  trials,
};
async function trial(arm) {
  const runtime = await unpackRuntime(pack, info.runtime);
  const sdk = createTelemetry();
  const events = [],
    receipts = [];
  try {
    const config = createLaunch({ runtime, model: filenames[0], alias: product.id });
    if (arm !== 'control') {
      // Sample once after the first control has populated the page cache.
      // All subsequent treatment arms get the same free-page grant.
      if (report.grantBytes === undefined) {
        const free = readFileSync('/proc/meminfo', 'utf8').match(/^MemFree:\s+(\d+) kB$/m);
        assert.ok(free);
        report.grantBytes = Number(free[1]) * 1024;
      }
      config.env.GGML_BACKEND_PATH = candidate;
      config.env.TRIAL_GRANT_BYTES = String(report.grantBytes);
    }
    const backend = digest(config.env.GGML_BACKEND_PATH);
    await runServer(config, {
      signal: new AbortController().signal,
      sdk: {
        ...sdk,
        providerCosts(row, activation) {
          if (row.projections !== undefined) {
            events.push(row);
            return;
          }
          sdk.providerCosts(row, activation);
          if (row.work) receipts.push(row);
        },
      },
      async onReady({ send, waitIdle, signal }) {
        const start = performance.now();
        const response = await send('/v1/chat/completions', request, signal);
        assert.equal(response.statusCode, 200);
        let firstMs,
          answer = '',
          timings,
          done = false;
        const scores = [];
        for await (const line of createInterface({ input: response })) {
          if (!line.startsWith('data: ')) continue;
          if (line === 'data: [DONE]') {
            done = true;
            continue;
          }
          const chunk = JSON.parse(line.slice('data: '.length));
          const c = chunk.choices[0];
          if (c?.delta?.content) {
            answer += c.delta.content;
            firstMs ??= performance.now() - start;
          }
          scores.push(...(c?.logprobs?.content ?? []));
          if (chunk.timings) timings = chunk.timings;
        }
        const totalMs = performance.now() - start;
        await waitIdle();
        assert.ok(done && answer.length && firstMs > 0 && timings.predicted_n > 0);
        // The stop event has no content delta and carries no logprobs.
        assert.equal(scores.map((s) => s.token).join(''), answer);
        assert.ok(scores.every((s) => s.top_logprobs.length === request.top_logprobs));
        const scoreKappa = kappa(Buffer.from(JSON.stringify(scores)));
        if (trials.length) {
          assert.equal(answer, trials[0].answer);
          assert.equal(scoreKappa, trials[0].scoreKappa);
        }
        const leaves = events.at(-1);
        if (arm !== 'control')
          assert.ok(
            leaves?.plansReused && leaves.promptProjections && leaves.grantBytes === report.grantBytes,
          );
        const decode = receipts.slice(-(timings.predicted_n - 1));
        const routedNs = decode.reduce((n, x) => n + x.work.routed, 0);
        const row = {
          arm,
          backend,
          answer,
          scoreKappa,
          scoredTokens: scores.length,
          firstMs,
          totalMs,
          timings,
          routedNs,
          promptRoutedNs: receipts
            .slice(0, receipts.length - decode.length)
            .reduce((n, x) => n + x.work.routed, 0),
          leaves,
        };
        console.error(JSON.stringify(row));
        trials.push(row);
        writeFileSync('.local/leaves/trials.json', JSON.stringify(report, null, 2) + '\n');
      },
    });
  } finally {
    await sdk.shutdown();
    await rm(runtime, { recursive: true, force: true });
  }
}
for (const arm of ['control', 'leaves', 'leaves', 'control']) await trial(arm);
console.log(JSON.stringify(report, null, 2));
