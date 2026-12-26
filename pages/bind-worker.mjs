// The pinned wllama distribution embeds this worker as a JS string. Check
// against its source before inserting the same Prism reader as the host.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

const input = 'esm/index.js';
const code = readFileSync(input, 'utf8');
const original = readFileSync('src/workers-code/llama-cpp.js', 'utf8');
const marker = /^var LLAMA_CPP_WORKER_CODE = (.+);$/m;
const prior = JSON.parse(code.match(marker)[1]);
if (prior !== original && !prior.includes('PrismFrame.receive(data, name, offset, req_size)')) {
  throw new Error('Unexpected wllama worker source');
}
const prelude = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/prism/transport.mjs', import.meta.url))],
  bundle: true, minify: true, format: 'iife', globalName: 'PrismFrame', write: false,
}).outputFiles[0].text;
const worker = original.replace('return new Uint8Array(data);',
  'return PrismFrame.receive(data, name, offset, req_size);');
if (worker === original) throw new Error('Missing worker read boundary');
writeFileSync(input, code.replace(marker, () =>
  'var LLAMA_CPP_WORKER_CODE = ' + JSON.stringify(prelude + worker) + ';'));
