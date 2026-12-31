import assert from 'node:assert/strict';
import test from 'node:test';
import {select} from '../.agents/skills/prism-host-performance/scripts/review.mjs';
import {evolution} from '../bare-metal/context/system/evolution.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {prove} from '../native/stream/lower.mjs';
import domain from '../native/equations/domain.json' with {type:'json'};
import decoder from '../bare-metal/context/system/decoder.json' with {type:'json'};
import snapshot from '../bare-metal/context/checks/integer/decoder.json' with {type:'json'};
import {verify,plan} from '../tools/stream/verify.mjs';
import {check} from '../tools/qualify-flows.mjs';
import receipt from '../prism/stream/equivalence.json' with {type:'json'};

test('peer review requires unambiguous installed Neon High support',()=>{
  assert.equal(select('other\na-neon-high enabled'),'a-neon-high');
  assert.throws(()=>select('a-neon-low'));
  assert.throws(()=>select('a-neon-high\nb-neon-high'));
});
test('only pointwise relations with the admitted barriers are streamable',()=>{
  const prior=prove(undefined,snapshot.admission);
  // The active decoder derives these two laws from the recurrence frontier.
  // Require the emitted restoration functions, in order, to match the
  // release proof even when their individual source definitions disappear.
  const {modelKappa,...model}=decoder.admission.prismModel;
  assert.equal(modelKappa,identity(model));
  assert(decoder.admission.complete && decoder.admission.semanticValid && !decoder.admission.contradictions.length);
  const cwd=process.cwd();
  try{
    process.chdir('bare-metal/context');
    const source=evolution(model.facets.desiredState.execution.evolution,kappa);
    const folds=Array.from(source.matchAll(/\bfold_([a-f0-9]+)\(/g),m=>'blake3:'+m[1]);
    assert.deepEqual(folds,[...prior.laws,...prior.laws]);
  }finally{process.chdir(cwd);}
  const rename=JSON.parse(JSON.stringify(domain).replaceAll('"correction"','"difference"'));
  assert.deepEqual(prove(rename,snapshot.admission),prior);
  const wrong=structuredClone(domain);
  wrong.delta.at(-1)[1].at(-1)[1][1][2]='keys';
  assert.throws(()=>prove(wrong,snapshot.admission));
  const changed=structuredClone(snapshot.admission);
  changed.prismModel.facets.desiredState.execution.indexed.diagonal.result.reverse();
  assert.throws(()=>prove(domain,changed));
});
test('both hosts must witness the same checked producer and successor',()=>{
  const dir='prism/stream';
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  assert.throws(()=>plan(dir,Buffer.alloc(0)));
  const graph=plan(dir);
  graph.steps.at(-1).requires.pop();
  assert.throws(()=>check(graph,receipt));
});

import {observations} from '../.agents/skills/prism-host-performance/scripts/observations.mjs';
import {readFileSync} from 'node:fs';
test('peer evidence separates nested timing and excludes prompt, response and score data',()=>{
  const measure=observations(name=>{
    const report=JSON.parse(readFileSync('prism/stream/'+name+'.json'));
    if(name==='result'){
      for(const row of report.teams.isolated)row.input=row.output='private';
      for(const row of report.cold.runs)row.content='private';
    }
    return report;
  });
  assert(!JSON.stringify(measure).includes('private'));
  assert(!Object.hasOwn(measure.chromium.prefill,'scores'));
  for(const work of measure.linux.isolated){
    assert(work.operatorNs.recurrent>0);
    assert(!Object.hasOwn(work.operatorNs,'dispatch'));
    assert(work.nestedWaitNs.dispatch>=0);
  }
});
