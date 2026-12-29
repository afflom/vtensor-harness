import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { chmodSync, copyFileSync, mkdirSync, renameSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { writeObjects } from '../node_modules/prism-code/src/uorc.mjs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { canonicalJson } from '../node_modules/prism-code/src/archive.mjs';
import { patchSet } from '../tools/release-contract.mjs';
import { modelKappa } from '../src/prism/admission.mjs';
import graph from '../prism/harness-model.json' with { type: 'json' };

const [bin, plugin] = process.argv.slice(2);
const { runtime, identity } = graph.facets.desiredState;
if (process.platform !== graph.facets.api.native.os || process.arch !== graph.facets.api.native.arch ||
    patchSet() !== runtime.patchKappa) throw Error('Unexpected release inputs');
const root = resolve('.local/build/sea');
mkdirSync(root, { recursive: true });
const sha256 = data => createHash('sha256').update(data).digest('hex');
const provider = readFileSync(plugin);
if (sha256(provider) !== runtime.native.providerSha256) throw Error('Unexpected vTensor provider');
const objects = new Map([['bin/llama-server', readFileSync(join(bin,'llama-server'))],
  ['bin/verify-stream',readFileSync(join(bin,'verify-stream'))],
  ['lib/libvtensor_backend.so', provider]]);
// Package only SONAMEs referenced by the pinned host, never the oracle plugin.
for (const name of ['libllama-server-impl.so','libllama-common.so.1','libllama.so.1',
    'libggml.so.1','libggml-base.so.1','libmtmd.so.1']) {
  objects.set('host-lib/' + name, readFileSync(join(bin, name)));
}
const entries = [...objects].map(([path, data]) => ({ path, kappa: kappa(data) }));
if (entries.find(e=>e.path==='lib/libvtensor_backend.so')?.kappa !==
    graph.facets.desiredState.execution.schedule.routed.backend)
  throw Error('Provider differs from the production flow');
const manifest = Buffer.from(canonicalJson({ graph: modelKappa, entries }));
const bundle = writeObjects([manifest, ...objects.values()], 6);
const seal = kappa(bundle);
const asset = join(root, 'host.uorc.gz');
writeFileSync(asset, gzipSync(bundle));
const licenses = join(root, 'licenses.txt');
const notices = [process.env.NODE_LICENSE || resolve(dirname(process.execPath), '../LICENSE'),
  'pages/licenses/libc.txt', 'pages/licenses/vtensor.txt', 'pages/licenses/verdant-tensor.txt', 'pages/licenses/uor-matmul.txt', 'pages/licenses/llama.cpp.txt',
  'pages/licenses/opentelemetry.txt', 'pages/licenses/hash-wasm.txt','pages/licenses/prism-code.txt',
  ...['ws','ajv','json-schema-traverse','fast-uri','fast-deep-equal'].map(name=>'node_modules/'+name+'/LICENSE'),
  'node_modules/require-from-string/license'];
writeFileSync(licenses, notices.map((f,i) => (i ? f.startsWith('node_modules/') ? f.split('/')[1] : f.split('/').pop() : 'Node.js') + '\n\n' + readFileSync(f, 'utf8')).join('\n\n'));
const main = join(root, 'main.cjs');
const output = join(root, 'node.blob');
await build({entryPoints:['tools/chat.mjs'],bundle:true,platform:'node',format:'cjs',target:'node22',
  outfile:main,define:{PRISM_RUNTIME_KAPPA:JSON.stringify(seal)},legalComments:'inline'});
const config = join(root, 'config.json');
writeFileSync(config, JSON.stringify({main:"main.cjs", output:"node.blob", disableExperimentalSEAWarning:true,
  assets: { runtime:"host.uorc.gz", licenses:"licenses.txt" }}));
execFileSync(process.execPath, ['--experimental-sea-config',config], {cwd:root,stdio:'inherit'});
const path = resolve('.local', runtime.native.artifact);
const temp = join(root,runtime.native.artifact);
copyFileSync(process.execPath, temp);
chmodSync(temp, 0o755);
execFileSync('node_modules/.bin/postject', [temp,'NODE_SEA_BLOB',output,'--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'], {stdio:'inherit'});
const digest = sha256(readFileSync(temp));
renameSync(temp,path);
writeFileSync(path + '.sha256', digest + '  ' + identity.name + '\n');
console.log({ path, modelKappa, seal, sha256:digest });
