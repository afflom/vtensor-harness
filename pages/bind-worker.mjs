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
if (prior !== original && !prior.includes('PrismFrame.receive(data, name, offset, req_size')) {
  throw new Error('Unexpected wllama worker source');
}
const prelude = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/prism/gather.mjs', import.meta.url))],
  bundle: true, minify: true, format: 'iife', globalName: 'PrismFrame', write: false,
}).outputFiles[0].text;
const worker = original
  .replace('msg({ callbackId, result: outputBuffer }', 'prismCells.settle(); msg({ callbackId, result: outputBuffer }')
  // Avoid speculative transfers into the following expert tensor.
  .replace('Math.min(READ_CHUNK, Math.max(left, seqWindow))', 'Math.min(READ_CHUNK, left)')
  .replace('readFileBytes = async (name, offset, req_size)', 'readFileBytes = async (name, offset, req_size, role)')
  .replace('args: [name, offset, req_size]', 'args: [name, offset, req_size, role]')
  .replace('return new Uint8Array(data);', 'if (Array.isArray(offset)) return data; await PrismFrame.payloadReady; return PrismFrame.receive(data, name, offset, req_size, role);');
if (!worker.includes('PrismFrame.receive(data, name, offset, req_size, role)') ||
    !worker.includes('args: [name, offset, req_size, role]') || worker.includes('Math.max(left, seqWindow)')) throw new Error('Missing worker read boundary');
const key = 'nbThread: this.nbThread,';
const binding = 'prismMemory: this.readWeight?.placement,';
if (!code.includes(key)) throw Error('Missing worker activation');
const bound=code.includes(binding)?code:code.replace(key,key+' '+binding);
writeFileSync(input, bound.replace(marker, () =>
  'var LLAMA_CPP_WORKER_CODE = ' + JSON.stringify(prelude + worker + `
const prismCells = PrismFrame.cellStore(sample => postMessage({verb:'fs.kv_confirm', args:[sample]}));
if (RUN_OPTIONS.prismMemory) prismCells.configure(RUN_OPTIONS.prismMemory);
const gatherViews = PrismFrame.tensorGather(readFileBytes, proof => postMessage({verb:'fs.view_confirm', args:[proof]}), prismCells.pool);
const readTensorViews = (name, base, offsets, stride, role, dest, route, ranks) => {
  if (ranks) ranks.workers=RUN_OPTIONS.nbThread;
  return gatherViews(name, base, offsets, stride, role, getHeapU8, dest, route, ranks);
};
`) + ';'));
