import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {request} from '../tools/continuity-contract.mjs';
import trial from '../prism/continuity.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import proof from '../prism/continuity-flow.json' with {type:'json'};

test('the executable view, host, ordered output and original catalog share provenance',()=>{
  assert.equal(trial.weights,catalog.root);
  for(const [path,id] of Object.entries(trial.sources))
    assert.equal(kappa(readFileSync(new URL('../'+path,import.meta.url))),id,path);
  assert.equal(trial.program,kappa(Buffer.from(JSON.stringify(trial.sources))));
  assert.equal(proof.verification.verified,true);
  assert.deepEqual(proof.verification.contradictions,[]);
  assert.deepEqual(proof.checkpoint.steps.map(({id,payloadKappa,requires})=>
    ({id,payloadKappa,requires})),request.steps);
});

test('fresh operand trials account once for publication and independently for each execution',()=>{
  assert.equal(trial.readAndVerifiedBytes,trial.stride*trial.views);
  assert.ok(trial.routes>1 && trial.views<trial.native.requests);
  assert.equal(trial.native.requests,trial.chromium.requests);
  assert.equal(trial.native.preparedBytesPerLeaf,trial.chromium.preparedBytesPerLeaf);
  for(const host of [trial.native,trial.chromium]){
    let views=0,requests=0,prepare=0,encoded=0,retained=0,fused=0;
    for(const [uses,g] of Object.entries(host.byUse)){
      views+=g.count;
      requests+=Number(uses)*g.count;
      assert.ok(g.beneficial>=0&&g.beneficial<=g.count);
      prepare+=g.setupNs;
      encoded+=g.encodedNs;
      retained+=g.residentNs;
      fused+=g.fusedNs;
    }
    assert.equal(prepare,host.preparationNs);
    assert.equal(fused,host.fusedNs);
    assert.equal(fused,host.firstAndPublishNs+(retained-host.firstRetainedNs));
    assert.equal(encoded,host.encodedNs);
    assert.equal(retained,host.retainedNs);
    assert.equal(views,trial.views);
    assert.equal(requests,host.requests);
    assert.equal(requests*trial.rows,trial.verifiedWords);
    assert.ok(host.selectedPreparedSourceBytesAvoided<=(requests-views)*trial.stride);
    assert.equal(host.selectedPreparedSourceBytesAvoided%trial.stride,0);
  }
});
