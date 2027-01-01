// Extract just the measured control library from the admitted Linux binary.
import {runtimeAsset} from '../stream/host.mjs';
import {readObjects} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import baseline from '../../prism/borrow/result.json' with {type:'json'};
import admission from '../../prism/borrow/emission.json' with {type:'json'};
const [file,out]=process.argv.slice(2);
const [manifest,...objects]=readObjects(runtimeAsset(readFileSync(file),baseline.build).runtime);
const {entries,graph}=JSON.parse(Buffer.from(manifest));
assert.equal(graph,baseline.build.modelKappa);
assert.equal(entries.length,objects.length);
const index=entries.findIndex(e=>e.path==='lib/libvtensor_backend.so');
assert(index>=0);
const bytes=objects[index];
assert.equal(kappa(bytes),entries[index].kappa);
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  admission.validation.prismModel.facets.desiredState.runtime.native.providerSha256);
writeFileSync(out,bytes,{flag:'wx'});
