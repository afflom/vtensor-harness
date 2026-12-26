import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createLaunch, parseCompletion, runServer } from '../src/host/llama-server.mjs';
import { buildSyntheticGguf, packGgufToUorc } from '../src/packer/gguf-uorc-packer.mjs';
import { restoreModel, writeModelLayout } from '../src/packer/model-layout.mjs';

function temporary(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'vtensor-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fixture(t) {
  const dir = temporary(t);
  const original = buildSyntheticGguf({
    tensors: Array.from({ length: 17 }, (_, i) => ({
      name: 'blk.' + i + '.weight', shape: [32, 1], ggmlTypeId: 8,
      data: new Uint8Array(34).fill(i + 1),
    })),
  });
  original[original.length - 1] = 222; // trailing alignment bytes must survive
  const packed = packGgufToUorc(original);
  assert.equal(packed.uorcBundles.length, 2);
  for (const { bundleIndex, archiveBytes } of packed.uorcBundles) {
    fs.writeFileSync(join(dir, 'bundle-000' + bundleIndex + '.uorc'), archiveBytes);
  }
  writeModelLayout(dir, original, packed);
  return { dir, original, target: join(dir, 'restored.gguf') };
}

test('native layout round-trips padding and small tiles across multiple sealed archives', async t => {
  const { dir, original, target } = fixture(t);
  await restoreModel(dir, target);
  assert.deepEqual(fs.readFileSync(target), Buffer.from(original));
  await assert.rejects(restoreModel(dir, target), /EEXIST/);
  assert.throws(() => packGgufToUorc(original.subarray(0, -32)), /tensor range/);
});

test('native restore checks both UORC seals and complete GGUF digest', async t => {
  for (const [file, message] of [
    ['bundle-0000.uorc', /integrity/], ['gguf-metadata.bin', /digest mismatch/],
  ]) {
    const { dir, target } = fixture(t);
    const path = join(dir, file);
    const bytes = fs.readFileSync(path);
    bytes[bytes.length - 1] ^= 1;
    fs.writeFileSync(path, bytes);
    await assert.rejects(restoreModel(dir, target), message);
  }
});

test('overlapping layout ranges cannot overwrite restored tensor bytes', async t => {
  const { dir, target } = fixture(t);
  const path = join(dir, 'gguf-layout.json');
  const info = JSON.parse(fs.readFileSync(path));
  info.ranges[1].offset = info.ranges[0].offset;
  fs.writeFileSync(path, JSON.stringify(info));
  await assert.rejects(restoreModel(dir, target), /overlapping/);
});

test('chat check requires a finished SSE stream with generated text', () => {
  const body = 'data: {"choices":[{"delta":{"content":"Hello"}}]}\r\n\r\n';
  const end = 'data: {"choices":[{"finish_reason":"stop"}],"timings":{"predicted_n":1}}\n\ndata: [DONE]\n';
  assert.equal(parseCompletion(body + end).timings.predicted_n, 1);
  assert.throws(() => parseCompletion(body), /Incomplete/);
  assert.throws(() => parseCompletion(end), /No completed/);
  assert.throws(() => parseCompletion(body + 'data: [DONE]'), /No completed/);
});

test('a CPU-only server cannot satisfy the native check, even with a listening socket message', async () => {
  const origin = 'http://127.0.0.1:18780';
  const config = {
    origin, server: process.execPath, cwd: process.cwd(), env: {},
    args: ['-e', 'console.error("CPU compute buffer size = 2 MiB");' +
      'console.error("listening on ' + origin + '");setInterval(()=>{},1000)'],
  };
  await assert.rejects(runServer(config, {
    check: true, timeout: 5000, signal: new AbortController().signal,
  }), /Missing vTensor/);
});

test('launcher uses a loopback-only isolated host and refuses competing CPU plugins', t => {
  const runtime = temporary(t);
  for (const dir of ['bin', 'lib', 'host-lib']) fs.mkdirSync(join(runtime, dir));
  const model = join(runtime, 'local model.gguf');
  fs.writeFileSync(model, '');
  fs.writeFileSync(join(runtime, 'lib/libvtensor_backend.so'), '');
  fs.writeFileSync(join(runtime, 'bin/llama-server'), '', { mode: 0o755 });
  const args = { runtime, model, alias: 'test', port: 8888 };
  const launch = createLaunch(args);
  assert.equal(launch.args[launch.args.indexOf('--host') + 1], '127.0.0.1');
  assert.equal(launch.env.GGML_BACKEND_PATH, join(runtime, 'lib/libvtensor_backend.so'));
  assert.ok(launch.args.includes(model));
  assert.equal(launch.args[launch.args.indexOf("--ctx-size") + 1], "0");
  assert.ok(launch.args.includes("--no-context-shift"));
  fs.writeFileSync(join(runtime, 'bin/libggml-cpu-avx.so'), '');
  assert.throws(() => createLaunch(args), /isolated/);
});

test('CLI rejects mutually exclusive sources and invalid ports before launch', () => {
  for (const args of [[], ['--model', 'm', '--packed', 'p'], ['--model', 'm', '--port', '70000']]) {
    const result = spawnSync(process.execPath, ['tools/chat.mjs', ...args], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--port/);
  }
});
