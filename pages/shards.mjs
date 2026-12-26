// wllama splits a large single Blob automatically, but assumes existing
// shards already fit a wasm32 file offset. Rebuild only the GGUF header and
// join file-backed slices so the same splitter also handles oversized shards.
export async function prepareWeights(model, gguf) {
  const { maxFileSize } = gguf.GGUF_SPLIT_CONFIG;
  const files = model.files.filter(f => f.metadata.originalURL !== model.mmprojUrl);
  if (files.length < 2 || !files.some(f => f.size >= maxFileSize)) return model.open();
  const blobs = await model.open();
  const weights = blobs.slice(0, files.length);
  const parts = [];
  const tensors = [];
  let offset = 0;
  let first;
  for (const [index, blob] of weights.entries()) {
    const h = await gguf.readHeader(blob);
    first ??= h;
    const number = h.kvs.find(k => k.key === 'split.no')?.raw;
    if (!number || new DataView(number.buffer, number.byteOffset, number.byteLength)
      .getUint16(number.length - 2, true) !== index || h.splitCount !== weights.length ||
        h.version !== first.version || h.alignment !== first.alignment ||
        !Number.isSafeInteger(h.dataStart) || h.dataStart >= blob.size) {
      throw new Error('Incompatible or incomplete GGUF shards');
    }
    const data = blob.slice(h.dataStart);
    const ordered = h.tensors.slice().sort((a, b) => a.offset - b.offset);
    const padded = Math.ceil(data.size / h.alignment) * h.alignment;
    if (ordered[0]?.offset !== 0) throw new Error('Invalid GGUF tensor layout');
    for (const [i, tensor] of ordered.entries()) {
      const end = ordered[i + 1]?.offset ?? padded;
      if (tensor.offset >= data.size || end <= tensor.offset || tensor.offset % h.alignment ||
          end - tensor.offset >= maxFileSize) throw new Error('Tensor cannot fit in a WebAssembly shard');
      tensors.push({ raw: tensor.raw, offset: offset + tensor.offset });
    }
    parts.push(data, new Uint8Array(padded - data.size));
    offset += padded;
  }
  const kvs = first.kvs.filter(k => !k.key.startsWith('split.'));
  const writer = new gguf.Writer();
  writer.u32(gguf.GGUF_MAGIC);
  writer.u32(first.version);
  writer.u64(tensors.length);
  writer.u64(kvs.length);
  for (const kv of kvs) writer.bytes(kv.raw);
  for (const t of tensors) {
    writer.bytes(t.raw);
    writer.u64(t.offset);
  }
  return [new Blob([writer.finish(first.alignment), ...parts]), ...blobs.slice(weights.length)];
}
