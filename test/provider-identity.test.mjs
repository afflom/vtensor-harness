import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {writeObjects} from '../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';
import model from '../prism/harness-model.json' with {type:'json'};

// Even a self-consistent, correctly addressed bundle must implement the
// backend named by the admitted application.
test('native admission requires the production backend identity', async () => {
  const stub = Buffer.from('unrelated numerical worker');
  const provider = {path:'lib/libvtensor_backend.so',kappa:kappa(stub)};
  for (const entries of [[],[provider]]) {
    const manifest = Buffer.from(JSON.stringify({graph:model.modelKappa,entries}));
    const bundle = writeObjects([manifest,...entries.map(()=>stub)],6);
    await assert.rejects(unpackRuntime(gzipSync(bundle),kappa(bundle)), /Unbound vTensor provider/);
  }
});
