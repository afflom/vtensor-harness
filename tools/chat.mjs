import { telemetry } from '../src/telemetry.mjs';
import { parseArgs } from 'node:util';
import { homedir, tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { createLaunch, runServer } from '../src/host/llama-server.mjs';

const help = `npm start -- (--model FILE.gguf | --packed DIRECTORY) [options]
npm run chat:check -- (--model FILE.gguf | --packed DIRECTORY) [options]

  --runtime DIR   Linux vTensor installation (VTENSOR_HOME or ~/.local/share/vtensor)
  --alias NAME    Model ID for /v1/models (default: input basename)
  --context N     Context tokens (default: 2048)
  --port N        Loopback port (default: 8080)
  --timeout N     Startup and check time limit in seconds (default: 180)`;

function integer(name, value, max) {
  if (!/^[1-9][0-9]*$/.test(value) || Number(value) > max) {
    throw new Error('--' + name + ' must be an integer between 1 and ' + max);
  }
  return Number(value);
}

async function main() {
  const string = { type: 'string' };
  const { values: args } = parseArgs({ options: {
    runtime: string, model: string, packed: string, port: string, context: string,
    alias: string, timeout: string, check: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (args.help) return console.log(help);
  if (Boolean(args.model) === Boolean(args.packed)) throw new Error(help);
  const port = integer('port', args.port ?? '8080', 65535);
  const context = integer('context', args.context ?? '2048', 1048576);
  const timeout = integer('timeout', args.timeout ?? '180', 86400) * 1000;
  const runtime = args.runtime || process.env.VTENSOR_HOME || join(homedir(), '.local/share/vtensor');
  const alias = args.alias ?? basename(resolve(args.model || args.packed), '.gguf');
  if (!alias.trim() || /[,\r\n]/.test(alias)) throw new Error('Supply a single --alias');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  let temp;
  try {
    let model = args.model;
    let modelKappa;
    if (args.packed) {
      const { restoreModel } = await import('../src/packer/model-layout.mjs');
      temp = mkdtempSync(join(tmpdir(), 'vtensor-chat-'));
      model = join(temp, 'model.gguf');
      modelKappa = await telemetry().run('model.restore', () => restoreModel(args.packed, model, controller.signal));
      console.error('Restored and verified ' + modelKappa);
    }
    controller.signal.throwIfAborted();
    const config = createLaunch({ runtime, model, port, context, alias });
    const result = await runServer(config, { check: args.check, timeout, signal: controller.signal });
    if (result) console.log(JSON.stringify({ ...result, modelKappa }, null, 2));
  } catch (error) {
    if (!controller.signal.aborted) throw error;
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
    if (controller.signal.aborted) process.exitCode = 130;
  }
}

main().catch(error => {
  console.error('Llama Chat: ' + error.message);
  process.exitCode = 1;
}).finally(() => telemetry().shutdown());
