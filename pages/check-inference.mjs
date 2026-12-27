// Run in a prepared Pages build. Only the test assets below are served.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const model = readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(model).digest('hex'),
  '270cba1bd5109f42d03350f60406024560464db173c0e387d91f0426d3bd256d',
  'Expected ggml-org/models tinyllamas/stories260K.gguf');
const { readHeader, Writer, GGUF_MAGIC } = await import(pathToFileURL(resolve('check-gguf.mjs')));
const h = await readHeader(new Blob([model]));
const tensors = [];
const experts = 4;

// Give each expert distinct F32 weights so swapped pages can affect the output.
for (const [i, t] of h.tensors.entries()) {
  const end = h.tensors[i + 1]?.offset;
  const data = model.subarray(h.dataStart + t.offset, end == null ? model.length : h.dataStart + end);
  if (!/ffn_(gate|down|up)\.weight$/.test(t.name)) {
    tensors.push({ raw: t.raw, data });
    continue;
  }
  const dims = Buffer.from(t.raw).subarray(12 + t.name.length);
  if (t.name.includes('ffn_gate.')) {
    const width = Number(dims.readBigUInt64LE());
    const router = new Writer();
    router.str(t.name.replace('gate', 'gate_inp'));
    router.u32(2);
    router.u64(width);
    router.u64(experts);
    router.u32(0);
    const weights = new Float32Array(width * experts).map((_, j) => Math.sin(j));
    tensors.push({ raw: router.finish(1), data: Buffer.from(weights.buffer) });
  }
  const matrix = new Writer();
  matrix.str(t.name.replace('.weight', '_exps.weight'));
  matrix.u32(3);
  matrix.bytes(dims.subarray(0, 16));
  matrix.u64(experts);
  matrix.bytes(dims.subarray(16));
  const base = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
  const copies = Array.from({ length: experts }, (_, j) =>
    Buffer.from(base.map(x => x * (1 + j / 10)).buffer));
  tensors.push({ raw: matrix.finish(1), data: Buffer.concat(copies) });
}
const w = new Writer();
w.u32(GGUF_MAGIC);
w.u32(h.version);
w.u64(tensors.length);
w.u64(h.kvs.length + 2);
// The synthetic model needs a context beyond the old deployment limit.
for (const k of h.kvs) {
  const raw = Buffer.from(k.raw);
  if (k.key === 'llama.context_length') {
    const at = raw.length - 4;
    raw.writeUInt32LE(raw.readUInt32LE(at) * 2, at);
  }
  w.bytes(raw);
}
for (const [key, value] of [['llama.expert_count', experts], ['llama.expert_used_count', 2]]) {
  w.str(key);
  w.u32(4);
  w.u32(value);
}
let offset = 0;
for (const t of tensors) {
  w.bytes(t.raw);
  w.u64(offset);
  offset += t.data.length;
}
const overlay = 'examples/main/overlay/src/lib/wllama/';
const routes = new Map([
  ['/', ['text/html', readFileSync(new URL('check-inference.html', import.meta.url))]],
  ['/tiny-moe.gguf', ['application/octet-stream', Buffer.concat([w.finish(h.alignment), ...tensors.map(t => t.data)])]],
  ['/cpu.wasm', ['application/wasm', readFileSync('esm/wasm/wllama.wasm')]],
  ['/harness.wasm', ['application/wasm', readFileSync(overlay + 'harness.wasm')]],
  ['/runtime.js', ['text/javascript', readFileSync('esm/index.js')]],
  ['/gguf.mjs', ['text/javascript', readFileSync('check-gguf.mjs')]],
  ['/weight-reader.mjs', ['text/javascript', readFileSync(overlay + 'weight-reader.mjs')]]
]);
const server = createServer((req, res) => {
  const asset = routes.get(req.url);
  if (!asset) return res.writeHead(404).end();
  res.writeHead(200, {
    'Cache-Control': 'no-store',
    'Content-Type': asset[0],
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp'
  });
  res.end(asset[1]);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + '/';
if (process.argv.includes('--headless')) {
  let browser;
  try {
    const { chromium } = await import(pathToFileURL(resolve('examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage();
    page.on('console',message=>{
      if (/Prism KV|vTensor context|abort|error|assert|failed|\.cpp:|\.c:/i.test(message.text())) console.error(message.text());
    });
    const failure = once(page, 'pageerror').then(([error]) => { throw error; });
    const run = async () => {
      await page.goto(url);
      await page.waitForFunction(() => /PASS|FAIL/.test(document.querySelector('#report').textContent), null, {timeout:0});
      const report = await page.locator('#report').innerText();
      console.log(report);
      assert.match(report, /PASS\s*$/);
    };
    await Promise.race([run(), failure]);
  } finally {
    await browser?.close();
    server.close();
  }
} else {
  console.log('Check CPU equivalence at ' + url);
  process.once('SIGINT', () => server.close());
}
