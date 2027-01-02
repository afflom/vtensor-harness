import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {admit} from './admit.mjs';
import {lower} from './lower.mjs';
import {cases} from './challenge.mjs';
import {classify} from './cost.mjs';
import {read} from '../headers/verify.mjs';
import {compare} from '../scoped-operand/history.mjs';
import {image} from '../scoped-operand/linked.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const {numerical}=await import('../platform/numerical-trial.mjs');
const {linked}=await import('../coefficient-grant/verify.mjs');
const inputs=['prism/scale-domain/outlined.json','prism/obligations/scale-domain.mjs','prism/obligations/support.mjs',
  'prism/obligations/evaluate.mjs','tools/packed-order/build.sh','tools/packed-order/qualify.sh',
  'tools/packed-order/meter.mjs','tools/packed-order/observe.mjs','tools/packed-order/account.mjs',
  'prism/products/rows.rs','tools/interleave/lower.mjs',
  'tools/interleave/check.rs','tools/ready/lower.mjs','tools/linear-use/build.sh','tools/linear-use/lower.mjs',
  'tools/coefficient-grant/oracle.mjs','tools/coefficient-grant/inspect.sh','tools/coefficient-grant/rows.mjs',
  'tools/coefficient-grant/verify.mjs','tools/coefficient-grant/lower.mjs','tools/scaled/rows.mjs',
  'tools/image/operands.mjs','tools/scoped-operand/linked.mjs','tools/scoped-operand/history.mjs',
  ...['lower.mjs','oracle.mjs','verify.mjs','build.sh','qualify.sh','cost.mjs','observe.mjs','challenge.mjs'].map(f=>'tools/scale-domain/'+f)];

export function realize(dir,create=false){
  const {span,rows,proof}=lower();
  assert.deepEqual(read(dir,'program'),proof);
  const sweep=read(dir,'oracle');
  assert.deepEqual(sweep,read('prism/coefficient-grant','oracle'));
  const execution=read(dir,'rows');
  const coverage=linked(execution);
  const references=compare(execution);
  const [base,wasm]=execution.modules.map(p=>p.module);
  const outlined=read('prism/scale-domain','outlined');
  assert.deepEqual(compare(outlined),references);
  assert.notEqual(outlined.modules[1].module,wasm);
  assert(Object.values(outlined.modules[1].stats).every(s=>s.dot===0));
  const priorRows=read('prism/packed-order','rows');
  assert.deepEqual(compare(priorRows),references);
  assert.notEqual(priorRows.modules[1].module,wasm);
  assert(!read('prism/scoped-operand','rows').modules.some(p=>p.module===wasm));
  const sites=read(dir,'linked');
  assert.equal(sites.module,wasm);
  assert.deepEqual(Object.keys(sites.sites).sort(),proof.law.families.map(p=>p.name).sort());
  for(const [key,site] of Object.entries(sites.sites)){
    assert.deepEqual(site.stats,execution.modules[1].stats[key]);
    assert.match(site.body,/^blake3:[0-9a-f]{64}$/);
    assert(site.calls.every(x=>/^call \$"?core::panicking::/.test(x)));
  }
  if(create){
    const file=name=>readFileSync(join(dir,'../wasm/activations/src',name+'.rs'),'utf8');
    assert(file('lib').includes(span));
    assert.equal(file('rows'),rows);
    assert.equal(identity(file('coordinates')),proof.adapter);
    const symbols=proof.law.families.map(({name})=>[name]);
    assert.deepEqual(image(join(dir,'../candidate/esm/wasm/wllama.wasm'),{symbols}),sites);
  }
  const meter=read(dir,'meter');
  const challenge=read(dir,'challenge');
  const outputs=cases().map(({name,exact})=>({name,answer:exact}));
  assert.deepEqual(challenge,[base,wasm].map(module=>({module,outputs})));
  const cost=classify(execution,sites,meter,proof.law);
  return {owner:{base,wasm,worker:prior.worker,relation:identity(proof)},
    witness:{proof,sweep,meter,cost,challenge,execution,coverage,references,sites}};
}
export const verify=numerical({admit,inputs,realize});
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
