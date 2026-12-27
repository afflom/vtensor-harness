// Compare the provider nonlinear operations independently of matrix products.
import { fixtureOutput } from './fixture-output.mjs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import model from '../prism/qwen.json' with { type: 'json' };
import { modelKappa } from '../src/prism/admission.mjs';

const browser = resolve(process.argv[2]);
const cwd = await mkdtemp(join(tmpdir(), 'qwen-activation-'));
const run = fixtureOutput(cwd);
const host = resolve('.local/build/native/build/bin');
const fixture = resolve('native/check-activations.cpp');
// Exercise each possible tail length of a binary32 SIMD128 row.
const lanes = 128 / (8 * Float32Array.BYTES_PER_ELEMENT);
const widths = Array.from({ length: lanes }, (_, tail) => String(model.geometry.embedding_length - tail));
try {
  run('g++', [
    '-std=c++17',
    '-O2',
    '-I' + resolve('.local/build/native/llama.cpp/ggml/include'),
    fixture,
    '-L' + host,
    '-Wl,-rpath,' + host,
    '-lggml',
    '-lggml-base',
    '-o',
    'check',
  ]);
  const native = widths
    .map((width) => run('./check', [width, resolve('.local/build/provider/release/libvtensor_backend.so')]))
    .join('');
  if (process.argv[3]) {
    const prior = widths.map(width => run('./check',[width,resolve(process.argv[3])])).join('');
    assert.ok(prior === native, 'vTensor provider changed activation results');
  }
  run('em++', [
    '-std=c++17',
    '-O1',
    '-fwasm-exceptions',
    '-pthread',
    '-msimd128',
    '-I' + join(browser, 'llama.cpp/ggml/include'),
    fixture,
    '-L' + join(browser, 'build/llama.cpp/ggml/src'),
    '-lggml-cpu',
    '-lggml-base',
    '-lggml',
    join(browser, 'libprism_activations.a'),
    '-sENVIRONMENT=node',
    '-sALLOW_MEMORY_GROWTH=1',
    '-o',
    'check.cjs',
  ]);
  const browserOutput = widths.map((width) => run(process.execPath, ['check.cjs', width])).join('');
  const reference = native.trim().split('\n');
  const rows = browserOutput.trim().split('\n');
  assert.ok(native.trim());
  assert.equal(rows.length, reference.length);
  const comparisons = {};
  for (const [i, line] of reference.entries()) {
    const [op, input, expected] = line.split(' ');
    const [operation, value, actual] = rows[i].split(' ');
    assert.equal(op, operation);
    assert.equal(input, value);
    assert.match(expected, /^[\da-f]{8}$/);
    assert.match(actual, /^[\da-f]{8}$/);
    const stat = (comparisons[op] ??= { samples: 0, differences: 0 });
    stat.samples++;
    if (actual !== expected) {
      stat.differences++;
      stat.example ??= { input, native: expected, browser: actual };
    }
  }
  console.log(comparisons);
  await writeFile(
    '.local/qwen-activations.json',
    JSON.stringify({ modelKappa, widths, comparisons }, null, 2) + '\n',
  );
  assert.ok(native === browserOutput, 'Nonlinear activation mismatch');
} finally {
  await rm(cwd, { recursive: true });
}
