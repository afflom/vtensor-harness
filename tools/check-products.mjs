// Run in the repository root after --verify with Emscripten active.
import { fixtureOutput } from './fixture-output.mjs';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import model from '../prism/qwen.json' with { type: 'json' };

import { paging } from '../src/prism/paging.mjs';
const rowLookup = new RegExp(paging.tensors.row);
const browser = resolve(process.argv[2]);
const weights = resolve(process.argv[3]);
const { readHeader } = await import(pathToFileURL(join(browser, 'check-gguf.mjs')));
const cwd = await mkdtemp(join(tmpdir(), 'qwen-rows-'));
const run = fixtureOutput(cwd);
const host = resolve('.local/build/native/build/bin');
const ggml = join(browser, 'llama.cpp/ggml');
const fixture = resolve('native/check-products.cpp');
try {
  run('g++', [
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
  const shapes = new Map();
  const files = ['cases', 'state'];
  const opened = [];
  try {
    for (const shard of model.shards) {
      const file = await open(join(weights, basename(new URL(shard.url).pathname)), 'r');
      opened.push(file);
      assert.equal((await file.stat()).size, shard.bytes);
      const slice = (start, end) => ({
        async arrayBuffer() {
          const bytes = new Uint8Array(end - start);
          let pos = 0;
          while (pos < bytes.length) {
            const { bytesRead } = await file.read(bytes, pos, bytes.length - pos, start + pos);
            assert.ok(bytesRead);
            pos += bytesRead;
          }
          return bytes.buffer;
        },
      });
      const header = await readHeader({ size: shard.bytes, slice });
      if (shard === model.shards[0]) {
        const key = model.architecture + '.ssm.state_size';
        const [field] = header.kvs.filter((k) => k.key === key);
        assert.ok(field);
        await writeFile(join(cwd, 'state'), field.raw.slice(-Uint32Array.BYTES_PER_ELEMENT));
      }
      for (const tensor of header.tensors) {
        const raw = new DataView(tensor.raw.buffer, tensor.raw.byteOffset, tensor.raw.byteLength);
        const word = BigUint64Array.BYTES_PER_ELEMENT;
        const rankAt = word + Number(raw.getBigUint64(0, true));
        const dims = rankAt + Uint32Array.BYTES_PER_ELEMENT;
        const rank = raw.getUint32(rankAt, true);
        if (
          rank < 2 ||
          !tensor.name.endsWith('.weight') ||
          tensor.name.endsWith('conv1d.weight') ||
          rowLookup.test(tensor.name)
        )
          continue;
        const id = raw.getUint32(dims + rank * word, true);
        const cols = Number(raw.getBigUint64(dims, true));
        const name = id + '-' + cols;
        const rows = Number(raw.getBigUint64(dims + word, true));
        if (!shapes.has(name) || shapes.get(name).rows < rows)
          shapes.set(name, { id, cols, rows, slice, at: header.dataStart + tensor.offset });
      }
    }
    await writeFile(
      join(cwd, 'cases'),
      Array.from(shapes.values(), (s) => s.id + ' ' + s.cols + '\n').join(''),
    );
    for (const line of run('./check', []).trim().split('\n')) {
      const [name, format, size, stride] = line.split(' ');
      const { at, slice, rows } = shapes.get(name);
      assert.ok(Number(size) > 0 && Number(size) <= rows * Number(stride), 'Product sample exceeds tensor');
      console.log(name, format, size);
      await writeFile(join(cwd, name), new Uint8Array(await slice(at, at + Number(size)).arrayBuffer()));
      files.push(name, name + '.input');
    }
  } finally {
    await Promise.all(opened.map((f) => f.close()));
  }
  const expected = run('./check', [resolve('.local/build/provider/release/libvtensor_backend.so')]);
  run('em++', [
    '-std=c++17',
    '-O1',
    '-fwasm-exceptions',
    '-pthread',
    '-msimd128',
    '-I' + join(ggml, 'include'),
    '-I' + join(ggml, 'src'),
    fixture,
    '-L' + join(browser, 'build/llama.cpp/ggml/src'),
    '-lggml-cpu',
    '-lggml-base',
    '-lggml',
    join(browser, 'libprism_activations.a'),
    ...files.flatMap((name) => ['--embed-file', name]),
    '-sENVIRONMENT=node',
    '-sALLOW_MEMORY_GROWTH=1',
    '-o',
    'check.cjs',
  ]);
  const actual = run(process.execPath, ['check.cjs']);
  assert.ok(expected.trim());
  const native = expected.trim().split('\n');
  const wasm = actual.trim().split('\n');
  assert.equal(wasm.length, native.length);
  const atRecurrent = native.indexOf('recurrent');
  assert.ok(atRecurrent > 0 && atRecurrent < native.length - 1);
  assert.equal(wasm.indexOf('recurrent'), atRecurrent);
  const perCase = atRecurrent / shapes.size;
  assert.ok(Number.isInteger(perCase));
  for (const [index, name] of [...shapes.keys()].entries()) {
    const at = index * perCase;
    console.log(
      name,
      native.slice(at, at + perCase).filter((word, i) => word !== wasm[at + i]).length,
      'different',
    );
  }
  assert.ok(
    native.slice(0, atRecurrent).every((word, i) => word === wasm[i]),
    'CPU product mismatch',
  );
  console.log(atRecurrent, 'CPU products match bit for bit');
  assert.ok(actual === expected, 'Recurrent score or state mismatch');
  console.log(native.length - atRecurrent - 1, 'recurrent words match bit for bit');
} finally {
  await rm(cwd, { recursive: true });
}
