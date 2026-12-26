import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { paging } from '../src/prism/paging.mjs';

const bytes = readFileSync('esm/wasm/wllama.wasm');
const module = new WebAssembly.Module(bytes);
const [glue] = WebAssembly.Module.customSections(module, 'wllama_js');
assert.ok(glue && bytes.includes(paging.buffer), 'Missing vTensor paging backend');
assert.match(new TextDecoder().decode(glue), /vtensor_page/);
const version = readFileSync('src/workers-code/generated.ts', 'utf8').match(/LIBLLAMA_VERSION = '([^']+)'/)[1];
assert.ok(bytes.includes(version), 'Runtime and JS versions differ');
const source = readFileSync(new URL('paging.patch', import.meta.url), 'utf8');
for (const op of Object.values(paging.operations)) assert.ok(source.includes('GGML_OP_' + op));
assert.equal(paging.rpcWorkers, 0);
assert.equal(paging.gpuLayers, 0);
assert.equal(paging.readAhead, false);
