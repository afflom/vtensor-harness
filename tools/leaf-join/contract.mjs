import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {demand} from '../../prism/obligations/demand.mjs';
import {identity} from '../../src/prism/intent.mjs';
import verifier from '../../prism/verifier.json' with {type:'json'};
import equations from '../../prism/obligations/equations.json' with {type:'json'};

// Each invocation binds one descriptor. Only the publication predicate
// reduces over leaves. Activation incidence enters after that reduction.
export function contract({transaction,port}){
  const text=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  const leaf=['leaf'],use=['leaf','incidence'];
  const result=demand({
    axes:use,
    sources:[['source','slice','immutable',leaf],['credit','slot','state',leaf],
      ['authorization','permission','seed',use],['readers','drain','seed',[]]],
    instructions:{
      prepare:{inputs:['slice','slot'],output:'unpublished',law:identity(transaction(text('../direct/transaction.mjs')))},
      verify:{inputs:['unpublished'],output:'proof',law:verifier.source},
      accept:{inputs:['unpublished','proof'],output:'private',
        law:identity([port(text('../direct/port.mjs')),text('./frontier.mjs'),text('../direct/shared.mjs')])},
      join:{inputs:['private'],output:'complete',reduce:true,law:identity(text('../../src/prism/gather.mjs'))},
      admit:{inputs:['private','complete','permission','drain'],output:'lease',law:identity(equations)}
    },
    nodes:{
      position:['prepare','source','credit'],proof:['verify','position'],
      checked:['accept','position','proof'],barrier:['join',leaf,'checked'],
      view:['admit','checked','barrier','authorization','readers']
    },
    observations:[['view','lease',use]]
  });
  const {steps,roots,release}=result.manifest;
  const view=steps[roots[0].step];
  const [checked,barrier]=view.args.map(ref=>steps[ref.step]);
  const [position,proof]=checked.args.map(ref=>steps[ref.step]);
  assert.equal(barrier.args[0].step,checked.step);
  assert.deepEqual(barrier.bound,checked.axes);
  assert.deepEqual(barrier.axes,[]);
  assert.deepEqual(position.axes,proof.axes);
  assert.deepEqual(proof.axes,checked.axes);
  assert.deepEqual(release[checked.step],[position.step,proof.step]);
  assert.deepEqual(release[view.step],[checked.step,barrier.step]);
  assert.deepEqual(view.axes.slice(0,-1),checked.axes);
  return result;
}
