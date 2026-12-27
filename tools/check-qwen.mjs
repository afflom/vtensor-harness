// Integration gate. Run from a built checkout with the prepared wllama tree as argv[2].
// The numeric prompt and comparison depth below describe a single test vector.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rm } from 'node:fs/promises';
import { product } from '../src/prism/qwen.mjs';
import { modelKappa } from '../src/prism/admission.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { createLaunch, runServer } from '../src/host/llama-server.mjs';
import { unpackRuntime } from '../src/native/bundle.mjs';
const build = resolve(process.argv[2]);
const { chromium } = await import(
  pathToFileURL(join(build, 'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs'))
);
const vector = { prompt: [0], temperature: 0, max_tokens: 1, logprobs: 5 };
const weights = join(
  process.env.XDG_DATA_HOME || join(homedir(), '.local/share'),
  product.id,
  product.root.replace(':', '-'),
);
const filenames = product.shards.map((s) => join(weights, basename(new URL(s.url).pathname)));
const nativePath = resolve('.local', product.id);
const nextn = process.argv.includes('--nextn');
const trial = { ...vector, max_tokens: 8, cache_prompt: false };
let nativeActivation, control;
async function nativeProbe() {
  const report = JSON.parse(
    execFileSync(nativePath, ['--verify'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }),
  );
  assert.equal(report.modelKappa, modelKappa);
  assert.equal(report.weights, product.root);
  const runtime = await unpackRuntime(readFileSync('.local/build/sea/host.uorc.gz'), report.runtime);
  const sdk = createTelemetry();
  let answer;
  try {
    const config = createLaunch({ runtime, model: filenames[0], alias: product.id, nextn });
    await runServer(config, {
      sdk,
      signal: new AbortController().signal,
      onReady: async ({ info, send, signal, activation }) => {
        nativeActivation = activation;
        assert.equal(info.meta.n_ctx, product.context);
        assert.equal(info.meta.n_ctx_train, product.context);
        async function run(options = {}) {
          const start = performance.now();
          const reply = await send(
            '/completion',
            {
              prompt: vector.prompt,
              temperature: vector.temperature,
              n_predict: vector.max_tokens,
              n_probs: vector.logprobs,
              ...options,
            },
            signal,
          );
          assert.equal(reply.statusCode, 200);
          const blocks = [];
          for await (const b of reply) blocks.push(b);
          const result = JSON.parse(Buffer.concat(blocks));
          return { ...result, elapsedMs: performance.now() - start };
        }
        const sample = () => run({ n_predict: trial.max_tokens, cache_prompt: trial.cache_prompt });
        if (nextn) {
          answer = await sample();
          return;
        }
        const cold = await run();
        const winner = cold.completion_probabilities[0].id;
        const prompt = [...vector.prompt, winner];
        answer = {
          cold,
          repeat: await run(),
          resample: await run({ logit_bias: { [winner]: false } }),
          extend: await run({ prompt }),
          extendedRepeat: await run({ prompt }),
        };
        control = await sample();
      },
    });
  } finally {
    await sdk.shutdown();
    await rm(runtime, { recursive: true });
  }
  return answer;
}
if (!nextn) execFileSync(process.execPath, ['tools/check-activations.mjs', build], { stdio: 'inherit' });
const overlay = 'examples/main/overlay/src/lib/wllama/';
const repo = process.cwd() + '/';
const native = await nativeProbe();
if (!nextn)
  execFileSync(process.execPath, ['tools/check-products.mjs', build, weights], { stdio: 'inherit' });
const artifact = readFileSync(join(build, 'esm/wasm/wllama.wasm'));
const [glue] = WebAssembly.Module.customSections(new WebAssembly.Module(artifact), 'wllama_js');
assert.match(new TextDecoder().decode(glue), /Number\(ids\)>>>0/);
if (!nextn) writeFileSync('.local/qwen-native.json', JSON.stringify(native, null, 2) + '\n');
const model = JSON.parse(readFileSync(repo + 'prism/qwen.json'));
const routes = {
  '/runtime.js': 'esm/index.js',
  '/cpu.wasm': 'esm/wasm/wllama.wasm',
  '/gguf.mjs': 'check-gguf.mjs',
};
for (const name of ['startup.mjs', 'weight-reader.mjs', 'shards.mjs', 'harness.wasm'])
  routes['/' + name] = overlay + name;
const server = createServer((req, res) => {
  const path = Object.hasOwn(routes, req.url) && routes[req.url];
  if (!path && req.url !== '/') return res.writeHead(404).end();
  res.writeHead(200, {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Content-Type': !path ? 'text/html' : path.endsWith('wasm') ? 'application/wasm' : 'text/javascript',
  });
  res.end(
    req.url === '/cpu.wasm'
      ? artifact
      : path
        ? readFileSync(join(build, path))
        : '<input type=file multiple>',
  );
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error', e));
  const roles = [],
    unused = [];
  page.on('console', (m) => {
    if (/Prism Qwen trunk=/.test(m.text())) roles.push(m.text());
    if (/unused tensor/.test(m.text())) unused.push(m.text());
    if (
      /Prism Qwen|unused tensor|vTensor context|probe|error|exception|abort|invalid|failed|allocat|memory|buffer size|qtest|n_ctx|warn/i.test(
        m.text(),
      )
    )
      console.error(new Date().toISOString(), m.text());
  });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.locator('input').setInputFiles(filenames);
  const output = await page.evaluate(
    async ({ model, config, vector, trial, nextn }) => {
      const { Wllama } = await import('./runtime.js');
      const { verifiedSnapshot, loadOptions, parseConfig } = await import('./startup.mjs');
      const { prepareWeights } = await import('./shards.mjs');
      const { planPages, pageOptions, createWeightReader, browserHost } = await import('./weight-reader.mjs');
      const gguf = await import('./gguf.mjs');
      const deployment = parseConfig({ ...config, load: { ...config.load, nextn } });
      const blobs = [...document.querySelector('input').files];
      console.log(
        'qtest verify',
        navigator.hardwareConcurrency,
        blobs.map((b) => b.size),
      );
      const snapshot = await verifiedSnapshot({
        url: model.shards[0].url,
        files: model.shards.map((s) => ({ size: s.bytes, metadata: { originalURL: s.url } })),
        size: model.shards.reduce((a, s) => a + s.bytes, 0),
        open: async () => blobs,
      });
      console.log('qtest verified', snapshot.root, snapshot.verifiedBytes);
      const plan = await planPages(snapshot, gguf);
      console.log('qtest plan', JSON.stringify(plan));
      const weights = await prepareWeights(snapshot, gguf);
      const activation = browserHost(pageOptions(loadOptions(deployment.load), plan), plan, deployment.ring);
      const reader = await createWeightReader(
        await (await fetch('./harness.wasm')).arrayBuffer(),
        activation.ring,
        deployment.budgets,
        plan,
        snapshot.root,
        activation,
      );
      const w = new Wllama({ default: new URL('cpu.wasm', location.href).href });
      const options = activation.options;
      console.log('qtest load', JSON.stringify(options));
      await w.loadModel(weights, { ...options, readWeight: reader.send });
      try {
        const info = w.getLoadedContextInfo();
        if (info.n_ctx !== plan.context || info.n_ctx_train !== plan.context)
          throw Error('Unexpected Qwen context');
        async function run(options = {}) {
          const opts = { ...vector, ...options };
          const lease = reader.grant(opts, plan.context);
          const start = performance.now();
          const result = await w.createCompletion(opts);
          const elapsedMs = performance.now() - start;
          lease.chunk(result);
          const receipt = lease.finish('ok');
          if (receipt.providerKappa !== activation.providerKappa) throw Error('Unexpected browser provider');
          console.log('qtest completed', elapsedMs, JSON.stringify(receipt.usage));
          return { result, receipt, elapsedMs };
        }
        if (nextn) return { trial: await run(trial), activation };
        const cold = await run();
        const winner = cold.result.choices[0].logprobs.content[0].id;
        const prompt = [...vector.prompt, winner];
        return {
          cold,
          repeat: await run(),
          resample: await run({ logit_bias: { [winner]: false } }),
          extend: await run({ prompt }),
          extendedRepeat: await run({ prompt }),
          reference: await run({ cache_prompt: false, max_tokens: vector.max_tokens + 1 }),
          trial: await run(trial),
          activation,
          verifiedBytes: snapshot.verifiedBytes,
        };
      } finally {
        await w.exit();
      }
    },
    { model, vector, trial, nextn, config: JSON.parse(readFileSync(repo + 'config.json')) },
  );
  const distribution = (rows) => rows.map((row) => [row.id, row.top_logprobs.map((t) => [t.id, t.logprob])]);
  const browserRows = ({ result }) => distribution(result.choices[0].logprobs.content);
  const sampled = nextn ? native : control;
  const scores = distribution(sampled.completion_probabilities);
  const providers = { native: nativeActivation, browser: output.activation };
  const trace = {
    vector: trial,
    scores,
    native: sampled.timings,
    browser: output.trial.result.timings,
    nativeMs: sampled.elapsedMs,
    browserMs: output.trial.elapsedMs,
    usage: output.trial.receipt.usage,
  };
  const evidence = {
    modelKappa,
    weights: product.root,
    providers,
    wasmSha256: createHash('sha256').update(artifact).digest('hex'),
    executableSha256: createHash('sha256').update(readFileSync(nativePath)).digest('hex'),
  };
  writeFileSync(
    '.local/' + (nextn ? 'draft' : 'target') + '-probe.json',
    JSON.stringify(
      { ...evidence, ...trace, browserScores: browserRows(output.trial), roles, unused },
      null,
      2,
    ),
  );
  assert.equal(scores.length, trial.max_tokens);
  for (const [, alternatives] of scores) assert.equal(alternatives.length, trial.logprobs);
  assert.deepEqual(browserRows(output.trial), scores);
  assert.deepEqual(unused, []);
  const { trunk, nextn: heads, tensors, role } = providers.browser.prediction;
  assert.ok(
    roles.some((line) =>
      line.includes(`Prism Qwen trunk=${trunk} nextn=${heads} tensors=${tensors} role=${role}`),
    ),
  );
  assert.deepEqual(providers.native.prediction, providers.browser.prediction);
  assert.equal(providers.browser.prediction.enabled, nextn);
  if (nextn) {
    const direct = JSON.parse(readFileSync('.local/qwen-comparison.json'));
    for (const key of ['modelKappa', 'weights', 'wasmSha256', 'executableSha256'])
      assert.equal(evidence[key], direct[key]);
    assert.deepEqual(trace.vector, direct.control.vector);
    assert.deepEqual(scores, direct.control.scores);
    for (const host of Object.keys(providers)) {
      assert.notEqual(providers[host].providerKappa, direct.providers[host].providerKappa);
      const { draft_n, draft_n_accepted } = trace[host];
      assert.ok(draft_n > 0 && draft_n_accepted >= 0 && draft_n_accepted <= draft_n);
    }
    assert.deepEqual(trace.usage.draft, {
      proposed: trace.browser.draft_n,
      accepted: trace.browser.draft_n_accepted,
      rejected: trace.browser.draft_n - trace.browser.draft_n_accepted,
    });
    writeFileSync('.local/qwen-nextn.json', JSON.stringify({ ...evidence, ...trace }, null, 2) + '\n');
  } else {
    const scenarios = {};
    for (const [name, result] of Object.entries(native)) {
      const page = output[name];
      assert.equal(page.receipt.modelKappa, modelKappa);
      const { cached, prefill, generated } = page.receipt.usage;
      assert.equal(generated, vector.max_tokens);
      assert.equal(cached, result.timings.cache_n);
      assert.equal(prefill, result.timings.prompt_n);
      assert.equal(cached, name === 'cold' ? 0 : vector.prompt.length + Number(name === 'extendedRepeat'));
      const scores = browserRows(page);
      assert.deepEqual(scores, distribution(result.completion_probabilities), name);
      scenarios[name] = {
        scores,
        cached,
        prefill,
        nativeMs: result.elapsedMs,
        browserMs: page.elapsedMs,
        gatheredBytes: page.receipt.costs.gatheredBytes,
      };
      if (name !== 'cold' && name !== 'extend') {
        assert.equal(prefill, 0);
        assert.equal(page.receipt.costs.gathers, 0);
        assert.equal(page.receipt.costs.sourceBytes, 0);
        assert.equal(page.receipt.costs.acceptedBytes, 0);
      }
    }
    assert.equal(scenarios.cold.prefill, vector.prompt.length);
    assert.equal(scenarios.extend.cached, vector.prompt.length);
    assert.equal(scenarios.extend.prefill, 1);
    assert.equal(scenarios.extendedRepeat.cached, vector.prompt.length + 1);
    assert.deepEqual(scenarios.extendedRepeat.scores, scenarios.extend.scores);
    assert.notEqual(scenarios.resample.scores[0][0], scenarios.cold.scores[0][0]);
    assert.equal(output.reference.receipt.usage.cached, 0);
    assert.deepEqual(browserRows(output.reference), [...scenarios.cold.scores, ...scenarios.extend.scores]);
    const report = {
      ...evidence,
      control: trace,
      vector,
      native: distribution(native.cold.completion_probabilities),
      browser: browserRows(output.cold),
      repeated: browserRows(output.repeat),
      reference: browserRows(output.reference),
      scenarios,
      verifiedBytes: output.verifiedBytes,
      cold: output.cold.receipt.costs,
      warm: output.repeat.receipt.costs,
    };
    writeFileSync('.local/qwen-comparison.json', JSON.stringify(report, null, 2) + '\n');
    assert.equal(report.browser.length, vector.max_tokens);
    assert.equal(report.browser[0][1].length, vector.logprobs);
    assert.ok(report.verifiedBytes < product.size);
    assert.ok(report.cold.acceptedBytes && report.cold.sourceBytes);
    assert.equal(report.warm.gatheredBytes, 0);
    assert.equal(report.warm.acceptedBytes, 0);
    assert.equal(report.warm.sourceBytes, 0);
    assert.deepEqual(report.repeated, report.browser);
    assert.deepEqual(report.browser, report.native);
  }
} finally {
  await browser?.close();
  server.close();
}
