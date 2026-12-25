// Native llama.cpp expects an intact GGUF. Keep bytes outside the tensor ranges
// separately, without duplicating the weights or changing the UORC v6 format.
import fs from 'node:fs';
import { join } from 'node:path';
import { Blake3, kappa, toHex } from '../../node_modules/prism-code/src/blake3.mjs';
import { layout } from '../../node_modules/prism-code/src/uorc.mjs';

const schemaVersion = 'vtensor.gguf-layout.v1';

function gaps(ranges, size) {
  let cursor = 0;
  const result = [];
  for (const { offset, length } of [...ranges].sort((a, b) => a.offset - b.offset)) {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
        length < 1 || offset < cursor || length > size - offset) {
      throw new Error('Invalid or overlapping GGUF tensor ranges');
    }
    if (offset > cursor) result.push({ offset: cursor, length: offset - cursor });
    cursor = offset + length;
  }
  if (cursor < size) result.push({ offset: cursor, length: size - cursor });
  return result;
}

export function writeModelLayout(dir, bytes, { sourceRanges, uorcBundles }) {
  const parts = gaps(sourceRanges, bytes.length).map(({ offset, length }) =>
    bytes.subarray(offset, offset + length));
  fs.writeFileSync(join(dir, 'gguf-metadata.bin'), Buffer.concat(parts));
  fs.writeFileSync(join(dir, 'gguf-layout.json'), JSON.stringify({
    schemaVersion, size: bytes.length, modelKappa: kappa(bytes),
    bundles: uorcBundles.map(bundle => bundle.label), ranges: sourceRanges,
  }, null, 2) + '\n');
}

function writeAt(fd, data, { offset, length }) {
  if (data.length < length) throw new Error('Truncated model data');
  let written = 0;
  while (written < length) {
    const n = fs.writeSync(fd, data, written, length - written, offset + written);
    if (!n) throw new Error('Short write restoring GGUF');
    written += n;
  }
}

export async function restoreModel(dir, target, signal) {
  const info = JSON.parse(fs.readFileSync(join(dir, 'gguf-layout.json'), 'utf8'));
  const { size, modelKappa, bundles, ranges } = info;
  if (info.schemaVersion !== schemaVersion || !Number.isSafeInteger(size) || size < 24 ||
      !Array.isArray(bundles) || !bundles.length || !Array.isArray(ranges) || !ranges.length) {
    throw new Error('Invalid GGUF layout. Repack from the original GGUF.');
  }
  const holes = gaps(ranges, size);
  const metadata = fs.readFileSync(join(dir, 'gguf-metadata.bin'));
  if (holes.reduce((n, gap) => n + gap.length, 0) !== metadata.length) {
    throw new Error('Incorrect GGUF metadata size');
  }
  const fd = fs.openSync(target, 'wx', 0o600);
  try {
    let cursor = 0;
    for (const gap of holes) {
      writeAt(fd, metadata.subarray(cursor), gap);
      cursor += gap.length;
    }
    let tile = 0;
    for (const [index, expected] of bundles.entries()) {
      signal?.throwIfAborted();
      const name = 'bundle-' + String(index).padStart(4, '0') + '.uorc';
      const archive = layout(await fs.promises.readFile(join(dir, name), { signal }));
      if (archive.format !== 6 || !archive.sealed || archive.label !== expected) {
        throw new Error('UORC integrity check failed for ' + name);
      }
      for (const object of archive.objects) {
        if (tile >= ranges.length) throw new Error('Excess GGUF tiles');
        writeAt(fd, object.bytes, ranges[tile++]);
      }
    }
    if (tile !== ranges.length) throw new Error('Missing GGUF tiles');
  } finally {
    fs.closeSync(fd);
  }
  const hash = new Blake3();
  for await (const chunk of fs.createReadStream(target, { signal })) hash.update(chunk);
  if ('blake3:' + toHex(hash.digest()) !== modelKappa) throw new Error('GGUF digest mismatch');
  return modelKappa;
}
