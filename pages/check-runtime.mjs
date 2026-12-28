import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { paging } from '../src/prism/paging.mjs';

const bytes = readFileSync('esm/wasm/wllama.wasm');
const module = new WebAssembly.Module(bytes);
const [glue] = WebAssembly.Module.customSections(module, 'wllama_js');
assert.ok(glue && bytes.includes(paging.buffer), 'Missing vTensor paging backend');
const sourceGlue = new TextDecoder().decode(glue);
assert.match(sourceGlue, /readTensorViews\([^)]*route,ranks\)/);
assert.match(sourceGlue,/rankBytes,prices:/);
for (const op of ['forecast','borrow','plan']) assert.ok(sourceGlue.includes('prismCells.'+op));
assert.ok(sourceGlue.includes('getHeapU8().buffer,Number(ids)>>>0,count'), 'Signed WASM32 selection address');
assert.ok(sourceGlue.includes('_prism_tail') && !sourceGlue.includes('pool.relieve'));
const version = readFileSync('src/workers-code/generated.ts', 'utf8').match(/LIBLLAMA_VERSION = '([^']+)'/)[1];
assert.ok(bytes.includes(version), 'Runtime and JS versions differ');
const source = readFileSync(new URL('paging.patch', import.meta.url), 'utf8');
for (const op of Object.values(paging.operations)) assert.ok(source.includes('GGML_OP_' + op));
assert.equal(paging.rpcWorkers, 0);
assert.equal(paging.gpuLayers, 0);
assert.equal(paging.readAhead, false);

assert.ok(bytes.includes('vTensor context grew'), 'Missing demand-driven context memory');
const runtime = readFileSync('esm/index.js', 'utf8');
assert.ok(!runtime.includes('wllama-compat@') && !runtime.includes('rpc_workers: loadResult.n_rpc_workers'));
assert.ok(runtime.includes('Missing or invalid Prism CPU plan'));
