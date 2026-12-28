// Only measurements from the supervisor's private comparison run are
// authorized here. No caller-supplied executable or production grants.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readFileSync,openSync,closeSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {generationPrice,chooseGeneration} from '../src/prism/generation.mjs';
import {timeline} from '../src/prism/schedule.mjs';
import {serialSchedule} from '../src/prism/frontier.mjs';

const [build,dir,vocab,...files]=process.argv.slice(2);
const read=file=>JSON.parse(readFileSync(file));
const runs=files.map(read);
assert.deepEqual(runs.map(r=>r.mode),['direct','verified']);
const [base]=runs;
const {binding,demand,domain,receipt,model,provider}=base;
assert.ok(['stream','residual'].includes(domain));
const proof=read('prism/prediction-'+domain+'.json');
assert.equal(identity(proof),receipt);
assert.equal(proof.provider,provider);
assert.equal(proof.binding,model);
const authority=identity({scope:'private comparison',receipt,model});
const trusted=new Set();
function compare(run){
  for(const field of ['binding','demand','domain','receipt','model','provider','inputs','source','prompt','completion'])
    assert.deepEqual(run[field],base[field]);
  const target=r=>r.trajectory.map(({key,token,position,scores})=>({key,token,position,scores}));
  assert.deepEqual(target(run),target(base));
  assert.deepEqual(run.schedule,serialSchedule(run.events,run.costs.peakBytes));
  assert.deepEqual(run.costs,timeline({steps:[]},run.schedule));
}
const capacity=process.availableMemory();
const offers=runs.map(run=>{
  compare(run);
  const {mode}=run;
  const proposal=mode==='verified'?proof.head:null;
  const program=identity({model,mode});
  const spec={binding,demand,provider,program,authority,proposal};
  const measurement=generationPrice(spec,run.schedule);
  trusted.add(identity(measurement));
  return {...spec,measurement,capacity,enabled:()=>run.costs.peakBytes<=process.availableMemory(),
    open(){
      const work=mkdtempSync(join(tmpdir(),'prism-choice-')),path=join(work,'observation');
      const fd=openSync(path,'wx',0o600);
      let result;
      try{
        execFileSync(process.execPath,['tools/verification-trial.mjs',build,dir,vocab,domain,mode],
          {stdio:['ignore',fd,'inherit']});
        result=read(path);
      }finally{closeSync(fd);unlinkSync(path);rmdirSync(work);}
      compare(result);
      assert.equal(result.mode,mode);
      assert.deepEqual(result.trajectory,run.trajectory);
      return result;
    }};
});
const grant=id=>trusted.has(id);
const plan=chooseGeneration({binding,demand},offers,grant);
const audit=chooseGeneration({binding,demand,proposal:proof.head},offers,grant);
assert.equal(audit.program,offers[1].program);
const selected=plan.open();
console.log(JSON.stringify({capacity,plan,audit,selected},null,2));
