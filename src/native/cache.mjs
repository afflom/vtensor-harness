import { spawnSync } from 'node:child_process';
import { SLOT_BYTES } from '../protocol/constants.mjs';
import { basename, join } from 'node:path';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { verifyShard } from '../prism/weights.mjs';
import { address, debit } from '../prism/admission.mjs';
import { equalKappa } from '../prism/simd.mjs';

async function size(path) {
  try {
    const s = await stat(path);
    if (!s.isFile()) throw Error('Expected a regular weight file');
    return s.size;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return null;
  }
}

async function verify(path, shard, signal, runtime) {
  if (await size(path) !== shard.bytes) throw Error('Unexpected length for ' + basename(path));
  const file = await open(path,'r');
  try {
    signal?.throwIfAborted();
    if (runtime) {
      // Advise the exact open description read by the verifier. Never evict
      // another instance's hot pages or mark its inference mapping single-use.
      const hint = spawnSync(join(runtime,'bin','verify-stream'),[],{stdio:[file.fd,'ignore','ignore']});
      if (hint.status !== 0) throw hint.error ?? Error('Unable to advise the shard verification stream');
    }
    return await verifyShard(file.createReadStream({signal,autoClose:false,
      highWaterMark:Math.min(shard.bytes,SLOT_BYTES)}),shard,signal);
  } finally {
    await file.close();
  }
}

// Resume only an exact suffix. A partial response can never become a shard
// until the entire file, including any pre-existing prefix, has the pinned κ.
export async function acquire(path, shard, { signal, fetcher = fetch, progress, runtime }) {
  if (await size(path) !== null) return verify(path, shard, signal, runtime);
  const temp = path + '.part';
  const start = (await size(temp)) ?? 0;
  if (start > shard.bytes) throw Error('Invalid partial weight length');
  // Read an existing prefix once, then feed each new block to storage
  // and to the same streaming verifier. No full second read after download.
  async function* blocks() {
    if (start) yield* createReadStream(temp, { signal, end: start - 1, highWaterMark: Math.min(start, SLOT_BYTES) });
    if (start === shard.bytes) return;
    const url = new URL(shard.url);
    if (url.protocol !== 'https:') throw Error('HTTPS required for weights');
    const headers = { 'Accept-Encoding': 'identity' };
    if (start) headers.Range = 'bytes=' + start + '-';
    const res = await fetcher(url, { headers, signal });
    if (res.status !== (start ? 206 : 200) || !res.body || new URL(res.url || url).protocol !== 'https:' ||
        (start && res.headers.get('content-range') !==
          'bytes ' + start + '-' + (shard.bytes - 1) + '/' + shard.bytes)) {
      await res.body?.cancel();
      throw Error('Invalid Qwen download response ' + res.status);
    }
    const file = await open(temp, start ? 'r+' : 'wx', 0o600);
    let pos = start;
    try {
      for await (const data of res.body) {
        signal?.throwIfAborted();
        debit('transportBytes',shard.bytes - pos,data.byteLength);
        let offset = 0;
        while (offset < data.length) {
          const { bytesWritten } = await file.write(data, offset, data.length - offset, pos);
          if (!bytesWritten) throw Error('Incomplete Qwen cache write');
          pos += bytesWritten;
          offset += bytesWritten;
        }
        progress?.(pos, shard.bytes);
        yield data;
      }
      await file.sync();
    } finally {
      await file.close();
    }
  }
  let verified;
  try {
    verified = await verifyShard(blocks(), shard, signal);
  } catch (error) {
    if (!signal?.aborted && error.message === 'Qwen shard identity mismatch') await rm(temp);
    throw error;
  }
  await rename(temp, path);
  return verified;
}

export async function prepareWeights(root, { shards, root: expected }, options, sdk) {
  const dir = join(root, expected.replace(':', '-'));
  const ordered = shards.map(({ bytes, kappa }) => ({ bytes, kappa }));
  if (!shards.length || !equalKappa(address(ordered), expected)) throw Error('Invalid model manifest');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const paths = shards.map(s => join(dir, basename(new URL(s.url).pathname)));
  if (new Set(paths).size !== shards.length) throw Error('Duplicate Qwen shard');
  const verified = [];
  for (const [i, shard] of shards.entries()) {
    const value = await sdk.run('weights.acquire', async op => {
      const result = await acquire(paths[i], shard, options);
      op.bytes(result.bytes);
      return result;
    });
    verified.push(value);
  }
  if (!equalKappa(address(verified), expected)) throw Error('Qwen model identity mismatch');
  return paths[0];
}
