// Linux release diagnostic. Run the two hosts separately on an idle machine.
// Supply the same streaming chat request JSON. A fresh provider is mandatory.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve, join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { probeBrowser } from './probe-browser.mjs';
import { checkpointHeaders } from './checkpoint-headers.mjs';
import { inventory, prediction } from '../src/prism/nextn.mjs';
import { expertWidth } from '../src/prism/context.mjs';
import catalog from '../prism/experts.json' with { type: 'json' };
import { product } from '../src/prism/qwen.mjs';

// Count only the logical matrix terms of the routed projections. A multiply
// and its contribution to a sum form one term. This excludes dense work.
export async function routeWork(build) {
  const headers = await checkpointHeaders(build);
  const roles = inventory(headers);
  assert.deepEqual(roles, prediction.roles);
  assert.equal(catalog.root, product.root);
  const width = expertWidth(headers[0].header, product.architecture);
  let tensors = 0,
    products = 0,
    bytes = 0;
  for (const [index, { entries }] of catalog.shards.entries()) {
    const { header } = headers[index];
    const byName = new Map(header.tensors.map((t) => [t.name, t]));
    for (const { name, start, stride } of entries) {
      const block = Number(/^blk\.(\d+)\./.exec(name)[1]);
      if (block >= roles.trunk) continue;
      const tensor = byName.get(name);
      assert.equal(start, header.dataStart + tensor.offset);
      const data = new DataView(tensor.raw.buffer, tensor.raw.byteOffset, tensor.raw.byteLength);
      const word = BigUint64Array.BYTES_PER_ELEMENT;
      const rankAt = word + Number(data.getBigUint64(0, true));
      const dims = rankAt + Uint32Array.BYTES_PER_ELEMENT;
      assert.equal(data.getUint32(rankAt, true), 3);
      const extent = (axis) => Number(data.getBigUint64(dims + axis * word, true));
      assert.ok(width <= extent(2));
      products += extent(0) * extent(1) * width;
      bytes += stride * width;
      tensors++;
    }
  }
  assert.ok(tensors && Number.isSafeInteger(products) && Number.isSafeInteger(bytes));
  return { tensors, width, multiplyAccumulatesPerPosition: products, expertBytesPerDecode: bytes };
}

let ticks;

// Linux proc_pid_stat fields 4, 14, 15. Start time distinguishes reused PIDs.
// read_bytes measures storage I/O attributed to the process, including read-ahead.
// It excludes page cache hits. It is independent of the worker's byte counters.
function meter(root) {
  const processes = new Map();
  for (const id of readdirSync('/proc').filter((id) => /^\d+$/.test(id))) {
    let stat;
    try {
      stat = readFileSync('/proc/' + id + '/stat', 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ');
    processes.set(+id, { parent: +fields[1], cpu: +fields[11] + +fields[12], start: fields[19] });
  }
  const ids = new Set([root]);
  let cpuSeconds = 0,
    diskBytes = 0;
  const pids = [];
  for (const pid of ids) {
    const row = processes.get(pid);
    pids.push(pid + '/' + row.start);
    cpuSeconds += row.cpu / ticks;
    const io = readFileSync('/proc/' + pid + '/io', 'utf8');
    diskBytes += Number(io.match(/^read_bytes: (\d+)/m)[1]);
    for (const [id, entry] of processes) if (entry.parent === pid) ids.add(id);
  }
  return { cpuSeconds, diskBytes, pids: pids.sort() };
}

export function metrics({ firstMs, totalMs, samples, timings, receipt, first }) {
  assert.ok(firstMs > 0 && totalMs >= firstMs);
  assert.equal(timings.cache_n, 0);
  assert.ok(timings.predicted_n > 1 && timings.predicted_ms > 0);
  assert.equal(samples.length, 3);
  const [start, visible, end] = samples;
  for (const s of samples) assert.deepEqual(s.pids, start.pids, 'Process tree changed during measurement');
  const steps = timings.predicted_n - 1; // Prefill supplies the first sample.
  const result = {
    promptTokens: timings.prompt_n,
    outputTokens: timings.predicted_n,
    firstMs,
    totalMs,
    decodeTokensPerSecond: (steps * 1000) / timings.predicted_ms,
    cpuSecondsToVisible: visible.cpuSeconds - start.cpuSeconds,
    diskBytesToVisible: visible.diskBytes - start.diskBytes,
    cpuSecondsPerDecode: (end.cpuSeconds - visible.cpuSeconds) / steps,
    diskBytesPerDecode: (end.diskBytes - visible.diskBytes) / steps,
  };
  if (receipt) {
    assert.equal(receipt.usage.cached, 0);
    assert.equal(receipt.usage.generated, timings.predicted_n);
    assert.equal(receipt.costs.unconfirmed, 0);
    // localBytes and gatheredBytes start at zero for a newly opened model.
    for (const key of ['localBytes', 'gatheredBytes', 'localMicros']) {
      result[key + 'ToVisible'] = first[key];
      result[key + 'PerDecode'] = (receipt.costs[key] - first[key]) / steps;
    }
  }
  return result;
}

// A browser can finish additional work while its first text delta waits
// in the event queue. Count the actual complete gathers after that sample.
// Refuse to attribute a partially observed gather to an entire position.
export function decodeWindow({metrics,costs},singlePosition) {
  const logicalBytes=costs.gatheredBytes-metrics.gatheredBytesToVisible;
  const readBytes=costs.localBytes-metrics.localBytesToVisible;
  const positions=logicalBytes/singlePosition.gatheredBytes;
  assert.ok(Number.isSafeInteger(positions) && positions>0 && positions<metrics.outputTokens);
  assert.ok(readBytes>=0 && readBytes<=logicalBytes);
  return {positions,logicalBytes,readBytes,readBytesPerPosition:readBytes/positions};
}

async function native(path, vector, samples) {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  const child = spawn(path, ['--port', String(port)], { stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = once(child, 'exit');
  const api = 'http://127.0.0.1:' + port + '/v1';
  const ready = new Promise((resolve, reject) => {
    createInterface({ input: child.stderr }).on('line', (line) => {
      console.error(line);
      if (line.endsWith(' ready at ' + api)) resolve();
    });
    exited.then(() => reject(Error('Native startup failed')), reject);
  });
  try {
    await ready;
    samples.push(meter(child.pid));
    const scores=[];
    const start = performance.now();
    const response = await fetch(api + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vector),
    });
    assert.equal(response.status, 200);
    let firstMs,
      timings,
      text = '',
      done = false;
    for await (const line of createInterface({ input: Readable.fromWeb(response.body) })) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice('data:'.length).trim();
      if (data === '[DONE]') {
        done = true;
        continue;
      }
      const frame = JSON.parse(data);
      if (frame.timings) timings = frame.timings;
      const position = frame.choices[0]?.logprobs?.content;
      if (position) scores.push(...position);
      const content = frame.choices[0]?.delta?.content;
      if (firstMs == null && content?.trim()) {
        firstMs = performance.now() - start;
        samples.push(meter(child.pid));
        console.error('First visible text (ms)',firstMs);
      }
      text += content ?? '';
    }
    const totalMs = performance.now() - start;
    samples.push(meter(child.pid));
    assert.ok(done);
    if (vector.logprobs) {
      assert.ok(scores.length>0 && scores.every(s=>Number.isFinite(s.logprob) &&
        s.top_logprobs?.length===vector.top_logprobs &&
        s.top_logprobs.every(p=>Number.isFinite(p.logprob))), 'Incomplete streamed scores');
    }
    return { firstMs, totalMs, text, timings, scores:vector.logprobs ? scores : undefined };
  } finally {
    child.kill('SIGTERM');
    await exited;
  }
}

async function main(host, path, input) {
  ticks = Number(execFileSync('getconf', ['CLK_TCK']));
  const vector = JSON.parse(readFileSync(input));
  assert.equal(vector.model, product.id);
  assert.ok(vector.stream && vector.stream_options?.include_usage && vector.cache_prompt === false);
  assert.ok(['native', 'browser'].includes(host));
  const samples = [];
  const build = resolve(path);
  const result =
    host === 'native'
      ? await native(build, vector, samples)
      : (
          await probeBrowser({
            build,
            artifact: readFileSync(join(build, 'esm/wasm/wllama.wasm')),
            vector,
            sample: () => {
              samples.push(meter(process.pid));
            },
          })
        ).output;
  console.log(
    JSON.stringify(
      {
        host,
        weights: product.root,
        text: result.text,
        executableSha256: host==='native' ? createHash('sha256').update(readFileSync(build)).digest('hex') : undefined,
        scores: result.scores,
        metrics: metrics({ ...result, samples }),
        routed: host === 'browser' ? await routeWork(build) : undefined,
        costs: result.receipt?.costs,
      },
      null,
      2,
    ),
  );
}
if (import.meta.main) await main(...process.argv.slice(2));
