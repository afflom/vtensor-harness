import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {verify,validate} from '../tools/continuity/verify.mjs';
import trial from '../prism/continuity/probe.json' with {type:'json'};
import result from '../prism/continuity/result.json' with {type:'json'};

test('a predecessor is useful only with proved residency and exact numerical agreement',()=>{
  assert(verify('prism/continuity'));
  for(const change of [
    t=>t.runtime=t.weights, t=>t.modelKappa=t.weights,
    t=>t.retained.positions--, t=>t.retained.bytes=0, t=>t.retained.cuts=0,
    t=>{t.live.cached--;t.live.fresh++;},
    t=>{t.reopened.cached--;t.reopened.fresh++;},
    t=>t.reopened.answer=t.cold.request, t=>t.live.request=t.cold.answer,
    t=>t.cold.cached++
  ]){
    const clone=structuredClone(trial);
    change(clone);
    assert.throws(()=>validate(clone,result.build));
  }
});

test('rebuild the application that issued the continuation',t=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-predecessor-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync(process.execPath,['tools/continuity/materialize.mjs',join(dir,'service')]);
});

import previous from '../prism/span-relations/result.json' with {type:'json'};
import control from '../prism/continuity/control.json' with {type:'json'};
import repeat from '../prism/continuity/repeat/probe.json' with {type:'json'};
import receipt from '../prism/continuity/repeat/continuation.json' with {type:'json'};
import {check} from '../tools/qualify-flows.mjs';
import {plan} from '../tools/continuity/verify.mjs';

test('the same divergence recovers more work in both trials than the prior release',()=>{
  for(const k of ['weights','runtime','modelKappa'])assert.equal(control[k],previous.build[k]);
  assert(check(plan('prism/continuity',repeat),receipt));
  for(const row of [trial,repeat]){
    assert.equal(row.weights,control.weights);
    assert.equal(row.input,control.input);
    assert.equal(row.generated,control.generated);
    assert.equal(row.live.request,control.live.request);
    assert.equal(row.live.answer,control.live.answer);
    assert(row.live.fresh<control.live.fresh);
    assert(row.live.cached>control.live.cached);
  }
});
