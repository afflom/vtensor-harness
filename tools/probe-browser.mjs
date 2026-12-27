// The release check and the standalone operation profile share the same
// checkpoint admission, worker startup and request settlement.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { product } from '../src/prism/qwen.mjs';

export const weights = join(
  process.env.XDG_DATA_HOME || join(homedir(), '.local/share'),
  product.id,
  product.root.replace(':', '-'),
);
export const filenames = product.shards.map((s) => join(weights, basename(new URL(s.url).pathname)));

export async function probeBrowser({ build, artifact, vector, trial, tokens, trace, sample, microBatch, recordRoutes=false }) {
  const { chromium } = await import(
    pathToFileURL(join(build, 'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs'))
  );
  const overlay = 'examples/main/overlay/src/lib/wllama/';
  const repo = process.cwd() + '/';
  const [glue] = WebAssembly.Module.customSections(new WebAssembly.Module(artifact), 'wllama_js');
  assert.match(new TextDecoder().decode(glue), /Number\(ids\)>>>0/);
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
    if (sample) await page.exposeFunction('sample', sample);
    page.on('pageerror', (e) => console.error('page error', e));
    const roles = [],
      unused = [], allocationFailures=[];
    page.on('console', (m) => {
      if (trace) trace(m.text());
      if (/Prism Qwen trunk=/.test(m.text())) roles.push(m.text());
      if (/bad_alloc|failed to allocate memory|out of memory/i.test(m.text())) allocationFailures.push(m.text());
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
      async ({ model, config, vector, trial, tokens, profile, fresh, microBatch, recordRoutes }) => {
        const { Wllama } = await import('./runtime.js');
        const { prepareChat, verifiedSnapshot, loadOptions, parseConfig } = await import('./startup.mjs');
        const { prepareWeights } = await import('./shards.mjs');
        const { planPages, pageOptions, createWeightReader, browserHost } =
          await import('./weight-reader.mjs');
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
        const activation = browserHost(
          pageOptions({ ...loadOptions(deployment.load), ...(microBatch ? { n_ubatch: microBatch } : {}) }, plan),
          plan,
          deployment.ring,
        );
        const reader = await createWeightReader(
          await (await fetch('./harness.wasm')).arrayBuffer(),
          activation.ring,
          deployment.budgets,
          plan,
          snapshot.root,
          activation,
        );
        // Record identities in a separate diagnostic run. Timed samples
        // and the shipped runtime never retain the receipt history.
        let requests;
        if (recordRoutes) {
          requests=[];
          const confirm=reader.send.confirm.bind(reader.send);
          reader.send.confirm=receipt=>{
            requests.push([receipt.stride,receipt.operands]);
            return confirm(receipt);
          };
        }
        const w = new Wllama({ default: new URL('cpu.wasm', location.href).href });
        const options = activation.options;
        console.log('qtest load', JSON.stringify(options));
        await w.loadModel(weights, { ...options, readWeight: reader.send });
        try {
          const info = w.getLoadedContextInfo();
          if (info.n_ctx !== plan.context || info.n_ctx_train !== plan.context)
            throw Error('Unexpected Qwen context');
          if (fresh) {
            await window.sample();
            const start = performance.now();
            prepareChat(vector);
            const lease = reader.grant(vector, plan.context);
            let firstMs,
              first,
              timings,
              text = '';
            const frames = await w.createChatCompletion({ ...vector, max_tokens: lease.maxTokens });
            for await (const frame of frames) {
              lease.chunk(frame);
              if (frame.timings) timings = frame.timings;
              const content = frame.choices[0]?.delta?.content;
              if (firstMs == null && content?.trim()) {
                firstMs = performance.now() - start;
                first = reader.stats();
                await window.sample();
              }
              text += content ?? '';
            }
            const receipt = lease.finish('ok');
            const totalMs = performance.now() - start;
            await window.sample();
            return { firstMs, first, totalMs, text, timings, receipt, activation, requests };
          }
          async function run(options = {}) {
            const opts = { ...vector, ...options };
            const lease = reader.grant(opts, plan.context);
            const start = performance.now();
            const result = await w.createCompletion(opts);
            const elapsedMs = performance.now() - start;
            lease.chunk(result);
            const receipt = lease.finish('ok');
            if (receipt.providerKappa !== activation.providerKappa)
              throw Error('Unexpected browser provider');
            console.log('qtest completed', elapsedMs, JSON.stringify(receipt.usage));
            return { result, receipt, elapsedMs };
          }
          if (profile) return { prefill: await run({ prompt: tokens, cache_prompt: false }), activation };
          const cold = await run();
          const winner = cold.result.choices[0].logprobs.content[0].id;
          const prompt = [...vector.prompt, winner];
          return {
            cold,
            repeat: await run(),
            resample: await run({ logit_bias: { [winner]: false } }),
            narrow: await run({ logprobs: 1, logit_bias: { [winner]: false } }),
            extend: await run({ prompt }),
            extendedRepeat: await run({ prompt }),
            reference: await run({ cache_prompt: false, max_tokens: vector.max_tokens + 1 }),
            trial: await run(trial),
            prefill: await run({ prompt: tokens, cache_prompt: false }),
            activation,
            verifiedBytes: snapshot.verifiedBytes,
          };
        } finally {
          await w.exit();
        }
      },
      {
        model,
        vector,
        trial,
        tokens,
        microBatch,
        profile: Boolean(trace),
        fresh: Boolean(sample),
        recordRoutes,
        config: JSON.parse(readFileSync(repo + 'config.json')),
      },
    );
    if (allocationFailures.length) throw Error(allocationFailures.join('\n'));
    return { output, roles, unused };
  } finally {
    await browser?.close();
    server.close();
  }
}
