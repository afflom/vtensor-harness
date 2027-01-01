// The immutable support and the ordered carry determine the worker axes.
// A host supplies its existing storage grant and the element layouts.
import assert from 'node:assert/strict';
import {demand,residence,realize} from '../../prism/obligations/demand.mjs';
import {evaluator} from '../../prism/obligations/evaluate.mjs';
import {support} from '../../prism/obligations/support.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import admission from '../../prism/capabilities.json' with {type:'json'};
import {pricing} from '../../bare-metal/context/system/algebra.mjs';

export function derive(laws,{v,w}){
  const {guest}=bindLifecycle({...admission,validation:v,wasm:w});
  const graph=demand({
    axes:['row','column','block'],
    sources:[['weight','encoded','immutable',['row','block']],
      ['activation','input','seed',['column','block']],['sum','carry','state',['row','column']]],
    instructions:{
      prepare:{inputs:['encoded'],output:'prepared',law:laws.prepare},
      apply:{inputs:['carry','prepared','input'],output:'partial',law:laws.apply},
      finish:{inputs:['partial'],output:'value',law:laws.finish,reduce:true}
    },
    nodes:{view:['prepare','weight'],next:['apply','sum','view','activation'],value:['finish',['block'],'next']},
    observations:[['value','value',['column','row']]]
  });
  const {ports,roots,steps}=graph.manifest;
  const [operand]=ports.filter(p=>p.mode==='immutable');
  const [result]=roots;
  const mask=axes=>axes.reduce((m,i)=>m|1<<i,0);
  const difference=(xs,ys)=>{
    const pending=guest.kappa_eval(mask(xs),mask(ys));
    return xs.filter(i=>pending&(1<<i));
  };
  const privateAxes=difference(result.write,operand.axes);
  const partition=difference(result.write,privateAxes);
  const plan=residence(graph,partition);
  const scope=realize(plan,{
    evaluate:({operands})=>operands,
    publish:products=>products.map(p=>p.shape),
    parallel:(workers,carriers,reads,writes)=>({workers,carriers,reads,writes}),
    lend:(slot,axes,body)=>({...body,lease:{slot,axes}})
  });
  const [carry]=scope.carriers,[read]=scope.reads;
  assert.deepEqual(read.sharedOver,privateAxes);
  assert.deepEqual(scope.lease,{slot:operand.slot,axes:partition});
  assert.deepEqual(carry.private,privateAxes);
  assert.deepEqual(carry.ordered,steps[result.step].bound);
  assert.deepEqual(scope.writes,[[...privateAxes,...partition]]);
  return {program:graph.key,scope,admission:w.blake3,price:pricing().key};
}

// Reassign the caller's simultaneous private storage. Both pointer vectors,
// the result matrix and the ordered carry must fit together. Verification
// uses a separate result matrix of at most the original area.
export function allocation(){
  const op=(result,...args)=>({args,result,pure:true});
  return support({inputs:{width:'extent',height:'extent',scratch:'extent',pointer:'bytes',scalar:'bytes',align:'bytes'},
    operators:{multiply:op('extent','extent','extent'),size:op('bytes','extent','bytes'),
      round:op('bytes','bytes','bytes'),add:op('bytes','bytes','bytes')},
    expressions:{area:['multiply','width','height'],pointerBytes:['size','width','pointer'],
      addresses:['round','pointerBytes','align'],links:['add','addresses','addresses'],
      cells:['size','area','scalar'],tile:['round','cells','align'],
      state:['size','scratch','scalar'],carry:['round','state','align'],
      views:['add','links','tile'],live:['add','views','carry']},
    roots:['live','area']});
}

export function storage(layout){
  const {pointer,scalar,align}=layout;
  for(const x of [pointer,scalar,align])assert(Number.isSafeInteger(x)&&x>0);
  const checked=n=>{
    assert(Number.isSafeInteger(n)&&n>0);
    return n;
  };
  const mul=(a,b)=>checked(a*b);
  const run=evaluator(allocation(),{
    multiply:mul,size:mul,round:(n,a)=>checked(Math.ceil(n/a)*a),add:(a,b)=>checked(a+b)
  });
  return (width,height,scratch)=>{
    const [bytes,area]=run(checked(width),checked(height),checked(scratch),pointer,scalar,align);
    return {bytes,area};
  };
}

export function solve(scope,layout){
  const {rows,columns}=layout;
  assert.deepEqual(scope.workers,[0]);
  assert.deepEqual(scope.reads.map(r=>r.sharedOver),[[1]]);
  assert.deepEqual(scope.carriers.map(c=>c.private),[[1]]);
  for(const x of [rows,columns])assert(Number.isSafeInteger(x)&&x>0);
  const cost=storage(layout);
  const grant=cost(columns,rows,columns);
  const fits=(n,h,w)=>{
    const {area,bytes}=cost(n,h,w);
    return bytes<=grant.bytes&&area<=grant.area;
  };
  // Minimize repeated operand visits, then minimize publication calls
  // within the same visit. No second state buffer or expanded rank tile.
  let width=columns;
  while(fits(width+1,1,width+1))width++;
  const heights=Array.from({length:width},(_,i)=>{
    let h=rows;
    while(!fits(i+1,h,width))h--;
    return h;
  });
  return {graph:allocation().key,layout,grant,width,heights};
}
