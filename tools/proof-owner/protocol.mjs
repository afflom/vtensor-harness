// Verify the generated prelude and ordered endpoints separately from the
// numerical outcomes. Console sees only opaque digests and graph edges.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {hash} from '../pins/lower.mjs';
const {graph,read,sources}=await import('../headers/verify.mjs');
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {proofOwner,placementOwner} from '../../prism/obligations/proof-owner.mjs';
import {prelude as residual} from './lower.mjs';
import {prelude as physical} from './placement.mjs';
import previous from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import volume from '../../prism/volume/pin.json' with {type:'json'};

export const tasks=['prefill','stream'];
export const phases={forward:['candidate','control'],reverse:['control','candidate']};
export const clocks={prefill:['elapsedMs','wallMs'],stream:['elapsedMs','wallMs','firstMs','afterFirstMs']};
export const variants=['residual','physical'];
export async function protocol(dir,action){
  const bindings=variants.map(name=>read(join(dir,name),'owner'));
  const [a,b]=bindings;
  assert.deepEqual(a.relation,proofOwner().key);
  assert.deepEqual(b.relation,[a.relation,placementOwner().key]);
  for(const [binding,program] of [[a,residual],[b,physical]]){
    assert.equal(binding.prior,previous.binding.operand.prelude);
    assert.equal(binding.next,hash(await program()));
    assert.equal(binding.wasm,previous.wasmSha256);
    assert.equal(binding.worker.modelKappa,previous.worker.modelKappa);
    for(const id of ['moduleSha256','workerSha256']){
      assert.match(binding.worker[id],/^[a-f0-9]{64}$/);
      assert.notEqual(binding.worker[id],previous.worker[id]);
      assert.notEqual(a.worker[id],b.worker[id]);
    }
  }
  const code=sources(['prism/obligations/proof-owner.mjs','prism/obligations/support.mjs',
    'tools/critical/lower.mjs','tools/settle/lower.mjs','tools/occupancy/probe.mjs',
    'tools/cover/trial.mjs','tools/probe-browser.mjs','tools/column-domain/resolve.mjs',
    'tools/column-domain/settle.mjs','tools/joins/promote.mjs',
    ...['lower.mjs','placement.mjs','probe.mjs','measure.sh','protocol.mjs'].map(f=>'tools/proof-owner/'+f)]);
  const plan=graph([
    ['operand',[],{code,volume,worker:previous.worker,wasm:previous.wasmSha256}],
    ['proof',['operand'],a],['placement',['proof'],b],
    ['comparison',['proof','placement'],{phases,tasks,clocks,
      rule:'no endpoint regression, one or more gains per order and combined',
      scope:'exploratory proof comparison and subsequent placement confirmation'}]
  ]);
  if(action==='issue'){
    assert(!existsSync(join(dir,'physical','forward-candidate-prefill.json')));
    assert(!existsSync(join(dir,'protocol.json')));
    writeRecord(join(dir,'protocol.json'),await issue(plan));
  }
  return check(plan,read(dir,'protocol'));
}
if(import.meta.main)console.log(await protocol(...process.argv.slice(2)));
