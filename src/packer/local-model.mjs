// Reassemble file-backed Blob slices in GGUF order. Only the current UORC
// archive and a hash chunk need to be read into JS memory.
import { Blake3, toHex } from '../../node_modules/prism-code/src/blake3.mjs';
import { layout } from '../../node_modules/prism-code/src/uorc.mjs';

export async function localModel(files) {
  const byName = new Map(files.map(file => [file.name, file]));
  if (files.length !== byName.size) throw new Error('Select files from one model only.');
  const required = name => {
    const file = byName.get(name);
    if (!file) throw new Error('Missing ' + name + '. Select a GGUF or a complete vTensor pack.');
    return file;
  };
  let blob;
  let name;
  if (files.length === 1 && /\.gguf$/i.test(files[0].name)) {
    blob = files[0];
    name = blob.name;
    if (/-\d{5}-of-\d{5}\.gguf$/i.test(name)) throw new Error('Select a single, unsplit GGUF.');
  } else {
    const info = JSON.parse(await required('gguf-layout.json').text());
    const metadata = required('gguf-metadata.bin');
    const { size, bundles, ranges, modelKappa } = info;
    if (info.schemaVersion !== 'vtensor.gguf-layout.v1' || !Number.isSafeInteger(size) || size < 24 ||
        !Array.isArray(bundles) || !bundles.length || !Array.isArray(ranges) || !ranges.length) {
      throw new Error('Invalid GGUF layout.');
    }
    const tiles = [];
    for (const [index, label] of bundles.entries()) {
      const file = required('bundle-' + String(index).padStart(4, '0') + '.uorc');
      const archive = layout(new Uint8Array(await file.arrayBuffer()));
      if (!archive.sealed || archive.format !== 6 || archive.label !== label) {
        throw new Error('Integrity check failed for ' + file.name);
      }
      for (const object of archive.objects) {
        const range = ranges[tiles.length];
        if (!range || !Number.isSafeInteger(range.length) || range.length <= 0 ||
            range.length > object.length) throw new Error('Invalid tile length.');
        tiles.push({ offset: range.offset, data: file.slice(object.offset, object.offset + range.length) });
      }
    }
    if (tiles.length !== ranges.length) throw new Error('Missing tensor tiles.');
    const parts = [];
    let cursor = 0;
    let used = 0;
    for (const { offset, data } of tiles.sort((a, b) => a.offset - b.offset)) {
      if (!Number.isSafeInteger(offset) || offset < cursor || offset > size - data.size) {
        throw new Error('Invalid GGUF tensor range.');
      }
      const next = used + offset - cursor;
      if (next > used) parts.push(metadata.slice(used, next));
      parts.push(data);
      used = next;
      cursor = offset + data.size;
    }
    if (metadata.size - used !== size - cursor) throw new Error('Incorrect GGUF metadata size.');
    parts.push(metadata.slice(used));
    blob = new Blob(parts);
    const hash = new Blake3();
    for (let i = 0; i < size; i += 1024 * 1024) {
      hash.update(new Uint8Array(await blob.slice(i, i + 1024 * 1024).arrayBuffer()));
    }
    const digest = toHex(hash.digest());
    if ('blake3:' + digest !== modelKappa) throw new Error('GGUF digest mismatch.');
    name = 'vTensor-' + digest.slice(0, 12) + '.gguf';
  }
  if (blob.size < 24 || await blob.slice(0, 4).text() !== 'GGUF') throw new Error('Invalid GGUF header.');
  name = name.slice(0, -5).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 160) || 'model';
  return { name: name + '.gguf', blob };
}
