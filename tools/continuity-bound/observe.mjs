// A separate observation of actual operand bindings at first visible
// content. Neither a route address nor a profiling clock goes to Console.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
const trial=new URL('../cover/trial.mjs?occupancy',import.meta.url);
const page=new URL('../probe-browser.mjs?coverage',import.meta.url);
const seen=new Set();
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==page.href&&url!==trial.href)return r;
  seen.add(url);
  let s=Buffer.from(r.source).toString();
  if(url===page.href){
    s=replace(s,'requests.push([receipt.stride,receipt.operands]);',
      "if(receipt.role==='expert')requests.push([receipt.stride,receipt.operands]);");
    s=replace(s,'first = reader.stats();','first = {...reader.stats(),groups:requests.length};');
  }else{
    s=replace(s,"if(task==='stream')options.sample=()=>{};","options.recordRoutes=true;options.sample=()=>{};");
    s=replace(s,'    save(row);',`
    const keys=['firstVisitCount','firstVisitBytes','firstReadBytes','firstVerifyBytes',
      'withinVisitCount','withinVisitBytes','withinReadBytes','withinResidentBytes','withinVerifyBytes',
      'localBytes','localUniqueBytes','leafReads','proofJobs','transportColumns','routeMacs','transportProducts'];
    const scope=v=>Object.fromEntries(keys.map(k=>[k,v[k]]));
    const groups=output.first.groups;
    save({row,first:scope(output.first),total:scope(receipt.costs),groups,
      order:identity(output.requests),prefix:identity(output.requests.slice(0,groups))});`);
  }
  return {...r,source:s};
}});
await import('./trial.mjs').finally(()=>hook.deregister());
assert.equal(seen.size,2);
