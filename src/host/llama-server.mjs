import { availableParallelism } from 'node:os';
import { nativeHost } from '../prism/provider.mjs';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { contextPolicy } from '../prism/context.mjs';

// No public listener in the inference process. Only the Prism API receives
// user traffic. The host and provider live in a private, verified directory.
export function createLaunch({ runtime, model, alias, nextn }) {
  const bin = join(runtime, 'bin');
  const libraries = join(runtime, 'host-lib');
  for (const dir of [bin, libraries]) {
    if (readdirSync(dir).some(name => /^libggml-cpu.*\.so/.test(name))) {
      throw Error('Expected an isolated vTensor runtime');
    }
  }
  const activation = nativeHost(availableParallelism(),nextn);
  const {prediction} = activation;
  const width = String(activation.workers);
  const socketPath = join(runtime, 'inference.sock');
  return {
    server: join(bin, 'llama-server'), cwd: bin, alias, socketPath, activation,
    env: { LD_LIBRARY_PATH: libraries, GGML_BACKEND_PATH: join(runtime, 'lib/libvtensor_backend.so') },
    args: ['--offline', '--host', socketPath, '--no-ui', '--metrics',
      ...(prediction.enabled ? ['--spec-type',prediction.engine,'--spec-draft-n-max',String(prediction.depth)] : []),
      '--threads', width, '--threads-batch', width,
      '--model', model, '--alias', alias, '--ctx-size', String(contextPolicy.modelContextArgument),
      '--no-context-shift', '--parallel', String(contextPolicy.parallelSequences),
      '--gpu-layers', '0', '--fit', 'off', '--no-warmup', '-lv', '4'],
  };
}

export function exchange(socketPath, path, body, signal) {
  return new Promise((resolve, reject) => {
    const data = body && Buffer.from(JSON.stringify(body));
    const req = request({ socketPath, path, signal, method: data ? 'POST' : 'GET',
      headers: data ? { 'content-type': 'application/json', 'content-length': data.length } : {},
      agent: false }, resolve);
    req.on('error', reject);
    req.end(data);
  });
}

async function inspect(socket, path, signal) {
  const res = await exchange(socket, path, undefined, signal);
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  if (res.statusCode !== 200) throw Error('Native ' + path + ' returned HTTP ' + res.statusCode);
  return JSON.parse(Buffer.concat(chunks).toString());
}

export async function runServer(config, { signal, sdk, onReady }) {
  signal.throwIfAborted();
  const child = spawn(config.server, config.args, {
    detached: true, cwd: config.cwd, env: config.env, stdio: ['ignore', 'ignore', 'pipe']
  });
  const stopped = new AbortController();
  const closed = new Promise(resolve => {
    child.once('error', resolve);
    child.once('close', (code, reason) => resolve(Error('vTensor stopped (' + (reason ?? code) + ')')));
  });
  closed.then(error => stopped.abort(error));
  const lifetime = AbortSignal.any([signal, stopped.signal]);
  const evidence = new Set();
  const listening = new EventTarget();
  const log = createInterface({ input: child.stderr });
  let started = false;
  log.on('line', line => {
    const match = line.match(/\bvTensor\s+(model|compute|KV) buffer size\s*=/);
    if (match) evidence.add(match[1]);
    if (!started && /error|failed|unsupported|buffer size|not supported|vTensor context/i.test(line)) {
      console.error(line);
    }
    if (line.includes('listening on unix://' + config.socketPath)) {
      started = true;
      listening.dispatchEvent(new Event('ready'));
    }
  });
  try {
    const info = await sdk.run('inference.initialize', async op => {
      await once(listening, 'ready', { signal: lifetime });
      if (!['model','compute','KV'].every(name => evidence.has(name))) throw Error('Missing vTensor allocation evidence');
      const health = await inspect(config.socketPath, '/health', lifetime);
      const { data } = await inspect(config.socketPath, '/v1/models', lifetime);
      if (health.status !== 'ok' || data?.length !== 1 || data[0].id !== config.alias) {
        throw Error('Unexpected native inference identity');
      }
      op.provider(config.activation);
        op.contextSize(data[0].meta.n_ctx_train,data[0].meta);
      return data[0];
    });
    await onReady({ info, activation:config.activation, signal: lifetime, buffers: [...evidence],
      send: (path, body, requestSignal) => exchange(config.socketPath, path, body,
        AbortSignal.any([lifetime, requestSignal])) });
    if (stopped.signal.aborted && !signal.aborted) throw stopped.signal.reason;
  } catch (error) {
    if (!signal.aborted) throw stopped.signal.aborted ? stopped.signal.reason : error;
  } finally {
    if (!stopped.signal.aborted) {
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
      await closed;
      clearTimeout(timer);
    }
  }
}
