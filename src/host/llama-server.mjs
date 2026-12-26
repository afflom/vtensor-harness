import { contextPolicy } from '../prism/context.mjs';
import { telemetry } from '../telemetry.mjs';
import { spawn } from 'node:child_process';
import { accessSync, constants, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

export function createLaunch({ runtime, model, port, alias }) {
  const bin = resolve(runtime, 'bin');
  const server = join(bin, 'llama-server');
  const plugin = resolve(runtime, 'lib/libvtensor_backend.so');
  const libraries = resolve(runtime, 'host-lib');
  const origin = 'http://127.0.0.1:' + port;
  accessSync(server, constants.X_OK);
  accessSync(plugin, constants.R_OK);
  if (!statSync(model).isFile()) throw new Error('Expected a local GGUF file');
  accessSync(model, constants.R_OK);
  // GGML also scans the executable directory and current directory for plugins.
  for (const dir of [bin, libraries]) {
    const cpu = readdirSync(dir).find(name => /^libggml-cpu.*\.so/.test(name));
    if (cpu) throw new Error('Use an isolated vTensor runtime without ' + join(dir, cpu));
  }
  return {
    server, origin, alias, cwd: bin,
    env: { LD_LIBRARY_PATH: libraries, GGML_BACKEND_PATH: plugin },
    args: [
      '--offline', '--host', '127.0.0.1', '--port', String(port), '--cors-origins', origin,
      '--model', resolve(model), '--alias', alias, '--ctx-size', String(contextPolicy.modelContextArgument), '--no-context-shift',
      '--parallel', String(contextPolicy.parallelSequences), '--gpu-layers', '0', '--fit', 'off', '--no-warmup',
      '--ui', '--metrics', '-lv', '4',
    ],
  };
}

async function inspectServer({ origin, alias }, signal) {
  async function get(path) {
    const res = await fetch(origin + path, { signal, redirect: 'error' });
    if (!res.ok) throw new Error(path + ' returned HTTP ' + res.status);
    return res;
  }
  const health = await (await get('/health')).json();
  if (health.status !== 'ok') throw new Error('llama-server is not healthy');
  const ui = await get('/');
  if (!ui.headers.get('content-type')?.includes('text/html') ||
      !/Llama Chat/i.test(await ui.text())) {
    throw new Error('Missing Llama Chat assets. Install llama-server with the upstream UI enabled.');
  }
  const models = await (await get('/v1/models')).json();
  if (!models.data?.some(item => item.id === alias)) {
    throw new Error('Model missing from /v1/models: ' + alias);
  }
}

export function parseCompletion(sse) {
  const events = sse.split(/\r?\n/).filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trim());
  if (events.pop() !== '[DONE]') throw new Error('Incomplete chat stream');
  let text = '';
  let finishReason;
  let timings;
  for (const event of events) {
    const chunk = JSON.parse(event);
    if (chunk.error) throw new Error(chunk.error.message);
    const choice = chunk.choices?.[0];
    text += choice?.delta?.content ?? choice?.delta?.reasoning_content ?? '';
    finishReason = choice?.finish_reason ?? finishReason;
    timings = chunk.timings ?? timings;
  }
  if (!text.length || !['length', 'stop'].includes(finishReason)) {
    throw new Error('No completed text generation in chat stream');
  }
  return { finishReason, timings };
}

async function checkChat({ origin, alias }, signal) {
  const res = await fetch(origin + '/v1/chat/completions', {
    method: 'POST', signal, redirect: 'error',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: alias, messages: [{ role: 'user', content: 'Hi' }],
      stream: true, temperature: 0, max_tokens: 3,
    }),
  });
  if (!res.ok || !res.headers.get('content-type')?.includes('text/event-stream')) {
    throw new Error('Expected a chat event stream, received HTTP ' + res.status);
  }
  return parseCompletion(await res.text());
}

// An open port or a loaded plugin alone is insufficient evidence of vTensor execution.
export async function runServer(config, options) {
  return telemetry().run('native.server', op => launch(config, options, op));
}

async function launch(config, { check, timeout, signal }, parent) {
  const child = spawn(config.server, config.args, {
    // Own signal forwarding so Ctrl+C does not interrupt llama-server twice.
    detached: true, cwd: config.cwd, env: config.env, stdio: ['ignore', 2, 'pipe'],
  });
  const closed = new Promise(resolve => {
    child.once('error', error => resolve({ error }));
    child.once('close', (code, reason) => resolve({ code, reason }));
  });
  const stopped = new AbortController();
  closed.then(({ code, reason, error }) => stopped.abort(error ??
    new Error('llama-server exited (' + (reason ?? code) + ')')));
  const ready = AbortSignal.any([signal, stopped.signal, AbortSignal.timeout(timeout)]);
  const evidence = new Set();
  const listening = new EventTarget();
  const log = createInterface({ input: child.stderr });
  log.on('line', line => {
    process.stderr.write(line + '\n');
    const match = line.match(/\bvTensor\s+(model|compute|KV) buffer size\s*=/);
    if (match) evidence.add(match[1]);
    if (line.includes('listening on ' + config.origin)) listening.dispatchEvent(new Event('ready'));
  });
  try {
    await once(listening, 'ready', { signal: ready });
    if (!evidence.has('model') || !evidence.has('compute')) {
      throw new Error('Missing vTensor model or compute buffer evidence. Check the GGML plugin and host ABI.');
    }
    await telemetry().run('native.inspect', () => inspectServer(config, ready), parent);
    if (check) {
      const completion = await telemetry().run('native.chat_check', () => checkChat(config, ready), parent);
      return { schemaVersion: 'vtensor.chat-check.v1', model: config.alias, backend: 'vTensor',
        buffers: [...evidence], ui: 'Llama Chat', ...completion };
    }
    console.error('\nLlama Chat ready at ' + config.origin + '/\nOpenAI base URL ' + config.origin + '/v1\n');
    const done = AbortSignal.any([signal, stopped.signal]);
    if (!done.aborted) await once(done, 'abort');
    if (!signal.aborted) throw stopped.signal.reason;
  } catch (err) {
    if (signal.aborted) return;
    if (stopped.signal.aborted) throw stopped.signal.reason;
    if (ready.aborted) throw new Error('Timed out waiting for llama-server. Check the logs or increase --timeout.');
    throw err;
  } finally {
    if (!stopped.signal.aborted) {
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
      await closed;
      clearTimeout(timer);
    }
  }
}
