// Observe the same local image and grants as the unmodified release trial.
// Graph records carry only operation, representation and aggregate counters.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import {protocol} from './protocol.mjs';
await protocol(process.argv[2]+'/results');
const trial=new URL('../cover/trial.mjs?occupancy',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==trial.href)return r;
  let s=Buffer.from(r.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit('worker(build),prior.worker','worker(build),binding.worker');
  edit('if(task===\'prefill\')options.trace=()=>{};',`
    const events=[];
    options.trace=line=>{
      const index=line.indexOf('PRISM_');
      if(index<0)return;
      const tokens=line.slice(index).trim().split(/\\s+/);
      if(['PRISM_COST','PRISM_END'].includes(tokens[0]))events.push(tokens);
    };`);
  edit('    save(row);',`    save({row,first:output.first?.routeMacs,events});`);
  return {...r,source:s};
}});
assert.equal(process.argv[3],'candidate');
assert(['prefill','stream'].includes(process.argv[4]));
await import('../coefficient-grant/probe.mjs').finally(()=>hook.deregister());
