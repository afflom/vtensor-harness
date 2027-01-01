import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {execFileSync,spawn} from 'node:child_process';
import {check} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import control from '../../prism/pins/control.json' with {type:'json'};

// Resolve immutable evidence from the exact release whose worker is timed.
const {revision,graph}=control;
assert.match(revision,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const read=path=>execFileSync('git',['show',revision+':'+path],{encoding:'utf8'});
export const baseline=JSON.parse(read('prism/pins/lifecycle.json'));
const inputs=['tools/pins/sample.mjs','tools/pins/suite.mjs'].map(path=>[path,identity(read(path))]);
assert.equal(graph.steps.find(x=>x.id==='lifecycle').payloadKappa,identity({value:baseline,inputs}));
export const priorSeal=check(graph,JSON.parse(read('prism/pins/equivalence.json')));

// Link the timed control to the artifact that was actually published at
// that revision. A matching worker prefix alone cannot establish the page,
// arithmetic module or delivery evidence that accompanied it.
export async function verifyPreviousDelivery(){
  const site=JSON.parse(read('prism/pins/site.json'));
  assert.deepEqual(baseline.worker,JSON.parse(read('prism/worker.json')));
  const paths=['tools/pins/verify.mjs','tools/pins/seal.mjs','test/pages.test.mjs',
    'test/delivery.test.mjs','tools/pins/package.mjs','tools/pins/reproduce.sh'];
  const inputs=paths.map(path=>[path,identity(read(path))]);
  assert.equal(graph.steps.find(s=>s.id==='delivery').payloadKappa,identity({value:site,inputs}));
  for(const [path,digest] of Object.entries(site)){
    const object=spawn('git',['show',revision+':'+path],{stdio:['ignore','pipe','inherit']});
    const exit=once(object,'close');
    const hash=createHash('sha256');
    for await(const bytes of object.stdout)hash.update(bytes);
    assert.equal((await exit)[0],0,path);
    assert.equal(hash.digest('hex'),digest,path);
  }
  assert.deepEqual(Object.entries(site).filter(([path])=>path.endsWith('.wasm')).map(([,digest])=>digest),
    [baseline.wasmSha256]);
  return priorSeal;
}
