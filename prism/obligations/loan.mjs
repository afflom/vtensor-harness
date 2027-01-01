// An immutable derived view may remain at its producer when all uses
// belong to the same traversal and no result observes the view itself.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {residence} from './demand.mjs';

export function loan(graph,partition,step,difference){
  const region=residence(graph,partition);
  const {steps,ports,release,schedule,roots}=graph.manifest;
  const producer=steps[step];
  assert(producer&&!producer.bound.length&&producer.args.length);
  assert(producer.args.every(a=>ports[a.slot]?.mode==='immutable'));
  assert(!roots.some(r=>r.step===step));
  const users=steps.filter(s=>s.args.some(a=>a.step===step));
  assert(users.length);
  const scope=schedule.find(s=>s.steps.includes(step));
  assert(users.every(s=>scope.steps.includes(s.step)&&!s.bound.length));
  const last=users.at(-1).step;
  assert(release[last].includes(step));
  assert.deepEqual(difference(partition,producer.axes),[]);
  const uses=users.map(u=>{
    assert.deepEqual(difference(producer.axes,u.axes),[]);
    return {step:u.step,over:difference(u.axes,producer.axes)};
  });
  const view={program:region.program,partition:region.partition,step,axes:producer.axes,uses,last};
  return {view,key:identity(view)};
}
