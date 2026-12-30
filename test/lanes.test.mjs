import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {admit} from '../native/lanes/lower.mjs';
import {comparison} from '../.agents/skills/prism-host-performance/scripts/comparison.mjs';
import {plan,verify} from '../tools/lanes/verify.mjs';
import {check} from '../tools/qualify-flows.mjs';
import parent from '../prism/stream/numerical.json' with {type:'json'};
import prior from '../prism/equations/browser.json' with {type:'json'};
import current from '../prism/stream/browser.json' with {type:'json'};
import paired from '../prism/stream/comparison.json' with {type:'json'};
import receipt from '../prism/lanes/equivalence.json' with {type:'json'};

test('a row guard requires the authenticated input and unchanged exact consumer',()=>{
  assert.throws(()=>admit(parent.linux,Buffer.alloc(0),Buffer.alloc(0)),/unqualified producer/);
  const dir='prism/lanes';
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  assert.throws(()=>plan(dir,Buffer.alloc(0)));
  for(const edge of ['failed-row-effects','cross-host-equality']){
    const graph=plan(dir);
    const join=graph.steps.find(s=>s.id==='complete-row');
    assert(join.requires.includes(edge));
    join.requires=join.requires.filter(id=>id!==edge);
    assert.throws(()=>check(graph,receipt));
  }
});

test('a peer comparison excludes shortcuts, mixed workers and unbalanced evidence',()=>{
  const records=[prior,current];
  const stats=comparison(paired,records);
  assert(stats.chromium.pairs.some(p=>p.reverse));
  assert(stats.linuxRows['project.broadcast'].calls>0);
  for(const alter of [
    d=>{d.fresh[0].usage.cached++;},
    d=>{d.fresh[0].workers++;},
    d=>{d.modules.reverse();d.fresh.pop();},
    d=>{d.linux.pop();},
    d=>{d.wasm[0].beforeNs=NaN;},
    d=>{d.fresh.push(...d.fresh.slice(0,2));}
  ]){
    const changed=structuredClone(paired);
    alter(changed);
    assert.throws(()=>comparison(changed,records));
  }
});
test('reconstruction keeps host, reducer and authenticated compiler order',t=>{
  const tmp=mkdtempSync(join(tmpdir(),'prism-lanes-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const tree=join(tmp,'tree');
  execFileSync(process.execPath,['tools/lanes/materialize.mjs',tree]);
  const script=readFileSync(join(tree,'native/assemble.sh'),'utf8');
  const layers=['equations','stream','lanes'].map(layer=>script.indexOf('native/'+layer+'/lower.sh'));
  assert(layers.every((p,i)=>p>=0 && (!i||p>layers[i-1])));
});

import {overlap} from '../.agents/skills/prism-host-performance/scripts/comparison.mjs';
import results from '../prism/lanes/result.json' with {type:'json'};
test('identical demand survives reordering and changed outputs block timing attribution',()=>{
  const teams=structuredClone(results.teams);
  const a=overlap(teams);
  teams.overlap.reverse();
  assert.deepEqual(overlap(teams),a);
  for(const row of teams.isolated){
    assert(!JSON.stringify(a).includes(row.input));
    assert(!JSON.stringify(a).includes(row.output));
  }
  teams.overlap[0].output='changed';
  assert.throws(()=>overlap(teams));
});
