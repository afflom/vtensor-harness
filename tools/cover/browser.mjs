// Read the exact static distribution used for the offline chat trial.
// Run in a separate process so the release inspector resolves this site.
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {publishedWorker} from '../worker-identity.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import previous from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};

export function verifyBrowser(record,key){
  assert.equal(record.fixedProof,key);
  assert.equal(record.worker,previous.worker.workerSha256);
  const wasm=Object.keys(record.assets).filter(path=>path.endsWith('.wasm'));
  assert.equal(wasm.length,1);
  assert.equal(record.assets[wasm[0]],previous.wasmSha256);
  for(const digest of Object.values(record.assets))assert.match(digest,/^[a-f0-9]{64}$/);
  assert.match(record.scripts,/^blake3:[a-f0-9]{64}$/);
  assert(record.assets['index.html']&&record.assets['service-worker.js']);
  assert(Number.isSafeInteger(record.count)&&record.count>0);
  return record;
}

if(import.meta.main){
  const [dist,dir]=process.argv.slice(2);
  const target=resolve(dir,'browser.json');
  const fixedProof=JSON.parse(readFileSync(join(dir,'cover.json'))).key;
  process.chdir(dist);
  const {current}=await import('../continuous/check-site.mjs');
  const assets=current();
  const root='_app/immutable';
  const sw=readFileSync('service-worker.js','utf8');
  const markers=new Set([pin.catalog,'Open Prism folder',fixedProof,'Missing receiver settlement',
    'Fixed frame outside verified directory','settleFixed']);
  const files=readdirSync(root,{recursive:true}).filter(p=>p.endsWith('.js')).sort().map(p=>{
    const name=join(root,p);
    assert(sw.includes(name));
    const data=readFileSync(name);
    for(const key of markers)if(data.includes(key))markers.delete(key);
    return [name,createHash('sha256').update(data).digest('hex')];
  });
  assert.equal(markers.size,0,[...markers].join(', '));
  writeRecord(target,verifyBrowser({fixedProof,worker:publishedWorker(),assets,
    count:files.length,scripts:identity(files)},fixedProof));
}
