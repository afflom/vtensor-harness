// Reproduce the inlined, content-addressed package used by the host and worker.
import { readFileSync, writeFileSync } from 'node:fs';
import { canonicalJson } from '../node_modules/prism-code/src/archive.mjs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { writeObjects } from '../node_modules/prism-code/src/uorc.mjs';
import snapshot from '../prism/simd.json' with { type: 'json' };

const rules = Buffer.from(canonicalJson(snapshot));
const kernel = readFileSync(process.argv[2]);
const bridge = readFileSync('dist/harness.wasm');
const bundle = writeObjects([rules, kernel], 6);
writeFileSync('prism/substrate.json', JSON.stringify({
  uorcBase64: Buffer.from(bundle).toString('base64'),
}, null, 2) + '\n');
console.log(JSON.stringify({
  source: snapshot.pattern.uri, specification: snapshot.version,
  snapshotKappa: kappa(rules), kernelKappa: kappa(kernel),
  bundleKappa: kappa(bundle), bridgeKappa: kappa(bridge),
}));
