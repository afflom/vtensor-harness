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
    const config = createLaunch({ runtime, model: filenames[0], alias: product.id });
    await runServer(config, {
      sdk,
      signal: new AbortController().signal,
      onReady: async ({ info, send, signal }) => {
        assert.equal(info.meta.n_ctx, product.context);
        assert.equal(info.meta.n_ctx_train, product.context);
        const reply = await send(
          '/completion',
          {
            prompt: vector.prompt,
            temperature: vector.temperature,
            n_predict: vector.max_tokens,
            n_probs: vector.logprobs,
          },
          signal,
        );
        assert.equal(reply.statusCode, 200);
        const blocks = [];
        for await (const b of reply) blocks.push(b);
        answer = JSON.parse(Buffer.concat(blocks));
      },
    });
  } finally {
    await sdk.shutdown();
    await rm(runtime, { recursive: true });
  }
  return answer;
}
execFileSync(process.execPath, ['tools/check-activations.mjs', build], { stdio: 'inherit' });
const overlay = 'examples/main/overlay/src/lib/wllama/';
const repo = process.cwd() + '/';
const native = await nativeProbe();
execFileSync(process.execPath, ['tools/check-products.mjs', build, weights], { stdio: 'inherit' });
const artifact = readFileSync(join(build, 'esm/wasm/wllama.wasm'));
const [glue] = WebAssembly.Module.customSections(new WebAssembly.Module(artifact), 'wllama_js');
assert.match(new TextDecoder().decode(glue), /Number\(ids\)>>>0/);
writeFileSync('.local/qwen-native.json', JSON.stringify(native, null, 2) + '\n');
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
  page.on('console', (m) => {
    if (
      /probe|error|exception|abort|invalid|failed|allocat|memory|buffer size|qtest|n_ctx|warn/i.test(m.text())
    )
      console.error(new Date().toISOString(), m.text());
  });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.locator('input').setInputFiles(filenames);
  const output = await page.evaluate(
    async ({ model, config, vector }) => {
      const { Wllama } = await import('./runtime.js');
      const { verifiedSnapshot, loadOptions, parseConfig } = await import('./startup.mjs');
      const { prepareWeights } = await import('./shards.mjs');
      const { planPages, pageOptions, createWeightReader } = await import('./weight-reader.mjs');
      const gguf = await import('./gguf.mjs');
      const deployment = parseConfig(config);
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
      const reader = await createWeightReader(
        await (await fetch('./harness.wasm')).arrayBuffer(),
        deployment.ring,
        deployment.budgets,
        plan,
        snapshot.root,
      );
      const w = new Wllama({ default: new URL('cpu.wasm', location.href).href });
      const options = pageOptions(loadOptions(deployment.load), plan);
      console.log('qtest load', JSON.stringify(options));
      await w.loadModel(weights, { ...options, readWeight: reader.send });
      try {
        const info = w.getLoadedContextInfo();
        if (info.n_ctx !== plan.context || info.n_ctx_train !== plan.context)
          throw Error('Unexpected Qwen context');
        const opts = vector;
        const lease = reader.grant(opts, plan.context);
        const result = await w.createCompletion(opts);
        console.log('qtest completed', result.usage);
        lease.chunk(result);
        const receipt = lease.finish('ok');
        const repeat = reader.grant(opts, plan.context);
        const second = await w.createCompletion(opts);
        repeat.chunk(second);
        return {
          result,
          receipt,
          second,
          repeat: repeat.finish('ok'),
          verifiedBytes: snapshot.verifiedBytes,
        };
      } finally {
        await w.exit();
      }
    },
    { model, vector, config: JSON.parse(readFileSync(repo + 'config.json')) },
  );
  const first = output.result.choices[0].logprobs.content;
  const repeated = output.second.choices[0].logprobs.content;
  const distribution = (rows) => rows.map((row) => [row.id, row.top_logprobs.map((t) => [t.id, t.logprob])]);
  const report = {
    modelKappa,
    weights: product.root,
    wasmSha256: createHash('sha256').update(artifact).digest('hex'),
    executableSha256: createHash('sha256').update(readFileSync(nativePath)).digest('hex'),
    vector,
    native: distribution(native.completion_probabilities),
    browser: distribution(first),
    repeated: distribution(repeated),
    verifiedBytes: output.verifiedBytes,
    cold: output.receipt.costs,
    warm: output.repeat.costs,
  };
  writeFileSync('.local/qwen-comparison.json', JSON.stringify(report, null, 2) + '\n');
  assert.equal(output.receipt.modelKappa, modelKappa);
  assert.equal(output.repeat.modelKappa, modelKappa);
  assert.equal(report.browser.length, vector.max_tokens);
  assert.equal(report.browser[0][1].length, vector.logprobs);
  assert.ok(report.verifiedBytes < product.size);
  assert.ok(report.cold.acceptedBytes && report.cold.sourceBytes);
  assert.equal(report.warm.gatheredBytes, report.cold.gatheredBytes);
  assert.equal(report.warm.acceptedBytes, 0);
  assert.equal(report.warm.sourceBytes, 0);
  assert.deepEqual(report.repeated, report.browser);
  assert.deepEqual(report.browser, report.native);
} finally {
  await browser?.close();
  server.close();
}
