// Instantiate the previous physical-lifetime verifier for an unchanged
// kernel and file verifier. Verify the new numerical dependency separately.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {barriers} from '../overlap/verify.mjs';
import {identity} from '../../src/prism/intent.mjs';
import reference from '../../prism/verification.json' with {type:'json'};

const parent='prism/witness';
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=name=>identity(readFileSync(name,'utf8'));
const url=new URL('../witness/verify.mjs?rows',import.meta.url);
const hook=registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  let code=Buffer.from(result.source).toString();
  function bind(key,value){
    assert.equal(code.split(key).length,2,key);
    code=code.replace(key,()=>value);
  }
  bind("import {verify as previous,barriers} from '../overlap/verify.mjs';",
    "import {verify as previous} from './verify.mjs';import {barriers} from '../overlap/verify.mjs';");
  bind("const parent='prism/overlap';","const parent='prism/witness';");
  bind('assert.notEqual(expected,runtime.native.verifier);','assert.equal(expected,runtime.native.verifier);');
  // Both sides of this migration now implement activation-time verification.
  bind('const prepared=trial===sample.stream;','const prepared=true;');
  return {...result,source:code};
}});
const {plan:inherited}=await import(url).finally(()=>hook.deregister());
export function compare(before,after,build){
  const {task,native,prompt}=reference.coding;
  const [[winner]]=native;
  const samplers=[{logit_bias:{[winner]:false}},{}].map(value=>identity(value));
  const rows=[before,after];
  for(const trial of rows){
    const expected=trial===before?read(parent,'result').build:build;
    for(const k of ['modelKappa','weights','executableSha256'])assert.equal(trial[k],expected[k]);
    const {parallel,joined,independent}=trial;
    assert.equal(parallel,trial===before?samplers.length:1);
    assert(Number.isFinite(trial.elapsedMs)&&trial.elapsedMs>0);
    assert(Number.isFinite(trial.readyMs)&&trial.readyMs>0);
    for(const group of [joined,independent]){
      assert.deepEqual(group.map(r=>r.sampler),samplers);
      assert.equal(new Set(group.map(r=>r.visible)).size,samplers.length);
      assert.equal(new Set(group.map(r=>r.score)).size,samplers.length);
      for(const [i,row] of group.entries()){
        const control=before.independent[i];
        assert.equal(row.input,identity(task));
        assert.match(row.score,/^blake3:[a-f0-9]{64}$/);
        assert.equal(row.visible,control.visible);
        assert.equal(row.score,control.score);
        assert(row.ms>0&&row.prefill>=0);
        assert.equal(row.fresh+row.cached,prompt.length);
        if(group===independent||trial===before)assert.equal(row.cached,0);
      }
    }
  }
  const work=trial=>trial.joined.reduce((n,r)=>n+r.fresh,0);
  assert.deepEqual(after.joined.map(r=>r.fresh).sort((a,b)=>b-a),samplers.map((_,i)=>i?0:prompt.length));
  return {avoided:work(before)-work(after),positions:work(after),elapsedMs:rows.map(r=>r.elapsedMs)};
}
export async function plan(dir,file){
  const graph=await inherited(dir,file);
  const {steps}=graph;
  const bind=(id,value,...requires)=>{
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  };
  const sourceId=bind('row-law',[source('src/prism/row-access.mjs'),source('prism/frontier.patch'),
    ...['prepare.mjs','materialize.mjs','parent.mjs','build.sh','qualify.sh','check.mjs',
      'trial.mjs','verify.mjs'].map(f=>source('tools/rows/'+f))],'proof-ownership');
  const schedule=read(dir,'scheduling');
  assert.deepEqual(schedule,[false,true].map(temporary=>{
    const opens=Number(temporary)+2;
    return {temporary,opens,closes:opens,parks:opens};
  }));
  const retention=read(dir,'retention');
  const {events,snapshots}=retention;
  assert.equal(snapshots,1);
  const original=events.filter(e=>e!=='read-again');
  assert.equal(original.length+1,events.length);
  barriers({...retention,events:original});
  assert(events.indexOf('read-again')>events.indexOf('live'));
  assert(events.indexOf('read-again')<events.indexOf('proof-released'));
  const proofLifetime=bind('read-during-verification',[retention,source('tools/rows/retention.mjs')],sourceId,'physical-lifetimes');
  const lease=bind('team-transfer',schedule,proofLifetime);
  const control=read(dir,'control'),joined=read(dir,'joined');
  const proof=compare(control,joined,read(dir,'result').build);
  const baseline=bind('control',control,'linux-publication');
  const candidates=joined.joined.map((row,i)=>{
    const live=bind('live-'+i,row,lease);
    const cold=bind('reference-'+i,joined.independent[i],sourceId);
    return bind('equal-'+i,row.score,baseline,live,cold);
  });
  bind('numerical-sharing',[proof,joined],'execution',...candidates);
  return graph;
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action,file]=process.argv.slice(2);
  if(action==='issue'){
    assert(file);
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,file)));
  }
  console.log(await verify(dir));
}
