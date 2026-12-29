import { parseArgs } from 'node:util';
import { getRawAsset, isSea } from 'node:sea';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { rm } from 'node:fs/promises';
import { product } from '../src/prism/qwen.mjs';
import { telemetry } from '../src/telemetry.mjs';
import { createLaunch, runServer, extensions } from '../src/host/llama-server.mjs';
import { serviceStore } from '../src/native/session.mjs';
import { handoff } from '../src/native/handoff.mjs';
import { unpackRuntime } from '../src/native/bundle.mjs';
import { prepareWeights } from '../src/native/cache.mjs';
import { admit, serve, target } from '../src/native/api.mjs';
import { modelKappa, checkpointKappa } from '../src/prism/admission.mjs';

const help = product.title + '\n' + product.id + ' [--port PORT] [--verify | --version | --licenses | --help]\n' +
  'Listens on ' + target.host + ':' + target.port + ' by default. The first launch downloads ' +
  (product.size / 1e9).toFixed(2) + ' GB of model weights into the local data directory.\n' +
  '--verify checks the sealed runtime and model files without starting the API.';

async function main() {
  const flag = { type: 'boolean' };
  const { values } = parseArgs({ options: { help: flag, version: flag, verify: flag, licenses: flag,
    port: { type: 'string', default: String(target.port) } } });
  if (values.help) return console.log(help);
  if (values.version) return console.log(product.title, product.version, modelKappa);
  if (!isSea()) throw Error('Build the standalone executable with npm run native:build');
  if (values.licenses) return process.stdout.write(Buffer.from(getRawAsset('licenses')));
  if (!/^[1-9][0-9]*$/.test(values.port) || Number(values.port) > 65535) throw Error('Invalid --port');
  const sdk = telemetry({ serviceName: product.id, endpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT });
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  let runtime,entries;
  try {
    runtime = await sdk.run('native.unpack', () => unpackRuntime(getRawAsset('runtime'), PRISM_RUNTIME_KAPPA,files=>{entries=files;}));
    const facts = {
      explicitLaunch: isSea(), wasm: typeof WebAssembly.validate === 'function',
      nativePlatform: process.platform === target.os && process.arch === target.arch,
      loopback: target.host === '127.0.0.1', verifiedRuntime: Boolean(runtime),
      privateTransport: target.transport === 'unix', diagnosticChannel: process.stderr.writable,
      exportOptIn: !sdk.exporting || Boolean(process.env.OTEL_EXPORTER_OTLP_ENDPOINT),
      telemetry: sdk.signals.includes('traces') && sdk.signals.includes('metrics')
    };
    admit(sdk, 'acquire', facts);
    const root = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), product.id);
    console.error('Checking ' + product.title + ' in ' + root);
    let last;
    const model = await prepareWeights(root, product, { signal, runtime, progress(pos, size) {
      const percent = Math.floor(pos * 100 / size);
      if (percent !== last) console.error('Downloading model shard ' + percent + '%');
      last = percent;
    } }, sdk);
    facts.verifiedWeights = true;
    admit(sdk, 'load', facts);
    if (values.verify) {
      return console.log(JSON.stringify({ model: product.id, modelKappa, checkpointKappa,
        runtime: PRISM_RUNTIME_KAPPA, weights: product.root, bytes: product.size }));
    }
    const launch = { runtime, model, alias: product.id };
    const config = createLaunch(launch);
    const transfer=await handoff(config,entries,Number(values.port),sdk);
    const store=transfer?.store??await serviceStore(runtime);
    await runServer(config, { signal, sdk, onReady: backend => serve({...backend,transfer,store,extend:extensions({...backend,transfer},launch,sdk)}, facts, sdk, Number(values.port)) });
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    if (runtime) await rm(runtime, { recursive: true, force: true });
    await sdk.shutdown();
  }
}

main().catch(error => {
  console.error(product.title + ' — ' + error.message);
  process.exitCode = 1;
});
