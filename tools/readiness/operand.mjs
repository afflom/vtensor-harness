// Reuse a published numerical provider only under the complete prior
// executable, runtime, manifest and provider identities.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {readObjects,formatOf} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import previous from '../../prism/ordering/result.json' with {type:'json'};
import emission from '../../prism/ordering/emission.json' with {type:'json'};
import {verify} from '../ordering/verify.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const {build}=previous;
const model=emission.validation.prismModel.facets.desiredState;
export function provider(binary){
  assert.equal(sha(binary),build.executableSha256);
  const key=Buffer.from('runtime');
  const size=BigUint64Array.BYTES_PER_ELEMENT;
  // The admitted Node SEA stores length-prefixed asset names and values.
  const label=Buffer.alloc(size);
  label.writeBigUInt64LE(BigInt(key.length));
  const anchor=Buffer.concat([label,key]);
  const offset=binary.indexOf(anchor);
  assert(offset>=0&&offset===binary.lastIndexOf(anchor));
  const start=offset+anchor.length;
  const length=Number(binary.readBigUInt64LE(start));
  assert(length>0&&length<=binary.length-start-size);
  const runtime=gunzipSync(binary.subarray(start+size,start+size+length));
  assert.equal(kappa(runtime),build.runtime);
  assert.equal(formatOf(runtime),6);
  const [manifest,...objects]=readObjects(runtime);
  const {entries,graph}=JSON.parse(Buffer.from(manifest));
  assert.equal(graph,build.modelKappa);
  assert.equal(entries.length,objects.length);
  const index=entries.findIndex(e=>e.path==='lib/libvtensor_backend.so');
  assert(index>=0);
  const bytes=objects[index];
  assert.equal(entries[index].kappa,kappa(bytes));
  assert.equal(entries[index].kappa,model.execution.schedule.routed.backend);
  assert.equal(sha(bytes),model.runtime.native.providerSha256);
  return bytes;
}
if(import.meta.main){
  verify('prism/ordering');
  const bytes=provider(readFileSync(process.argv[2]));
  const dir='.local/build/provider/release';
  mkdirSync(dir,{recursive:true});
  writeFileSync(dir+'/libvtensor_backend.so',bytes,{flag:'wx'});
  const {checks}=JSON.parse(readFileSync('prism/ordering/contractions.json'));
  writeFileSync('.local/build/words.jsonl',checks.map(x=>JSON.stringify(x)).join('\n')+'\n',{flag:'wx'});
  console.log('Verified numerical provider',sha(bytes));
}
