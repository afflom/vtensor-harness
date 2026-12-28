import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createLaunch } from '../src/host/llama-server.mjs';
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

test('the isolated host keeps the entire model context and refuses competing plugins', t => {
  const runtime = temporary(t);
  for (const dir of ['bin','host-lib']) fs.mkdirSync(join(runtime,dir));
  const args = {runtime, model:'/verified/shard.gguf', alias:'test'};
  const launch = createLaunch(args);
  for(const flag of ['--threads','--threads-batch']) {
    assert.ok(launch.args.includes(flag));
    assert.equal(launch.args[launch.args.indexOf(flag)+1],String(launch.activation.available));
  }
  assert.ok(launch.args.includes('--no-context-shift'));
  assert.ok(launch.args.includes('--no-cache-idle-slots'));
  assert.equal(launch.args[launch.args.indexOf('--ctx-checkpoints')+1],'0');
  assert.equal(launch.args[launch.args.indexOf('--cache-ram')+1],'0');
  assert.equal(launch.args[launch.args.indexOf('--ctx-size')+1],'0');
  assert.ok(launch.socketPath.startsWith(runtime + '/'));
  assert.equal(launch.env.GGML_BACKEND_PATH,join(runtime,'lib','libvtensor_backend.so'));
  fs.writeFileSync(join(runtime,'host-lib','libggml-cpu.so'),'');
  assert.throws(()=>createLaunch(args), /isolated/);
});

test('the CLI names the shared release and refuses arbitrary model inputs', () => {
  const cli = (...args) => spawnSync(process.execPath,['tools/chat.mjs',...args],{encoding:'utf8'});
  const graph=JSON.parse(fs.readFileSync('prism/harness-model.json'));
  assert.equal(cli('--version').stdout.trim(),`Prism ${graph.version} ${graph.modelKappa}`);
  assert.match(cli('--help').stdout,/^Prism\nprism \[--port PORT\]/);
  assert.match(cli('--model','elsewhere.gguf').stderr,/Unknown option/);
});
