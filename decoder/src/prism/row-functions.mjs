// A scalar expression broadcasts over each ordered lane. A fold closes
// the lane index. Width, epsilon, gate scale and strides are bindings.
import {identity} from './intent.mjs';
import model from '../../prism/harness-model.json' with {type:'json'};
import {nonlinearLaws} from './activation-graph.mjs';

const exponential=model.facets.desiredState.execution.rowProgram.exponential;
const exp=x=>['Verdant.NaturalExponential.evaluate/f32',exponential,x];
const mul=(x,y)=>['mul32',x,y];
const sigmoid=x=>['div32',1,['add32',1,exp(['neg',x])]];
const mean=['cast32',['div64',['sum64',mul('x','x')],['cast64','extent']]];
const root=['sqrt32',['add32',mean,'epsilon']];
const weight=exp(['sub32','x',['max32','x']]);
const mass=['sum64',weight];

function immutable(tree){
  if(tree&&typeof tree==='object'){
    for(const next of Object.values(tree))immutable(next);
    Object.freeze(tree);
  }
  return tree;
}
export const expressions=immutable({
  rms:mul('x',['div32',1,root]),
  sigmoid:sigmoid('x'),
  softmax:mul(weight,['cast32',['reciprocal64',mass]]),
  hyper:mul('scale',['sum32',mul('x',sigmoid('gate'))])
});

// Prove that expansion of the named normalization and fused sigmoid
// reduction uses the same operations as the admitted graph. The provider
// must separately establish the ordered axis layout of a fused reduction.
export function rowContracts(programs=expressions){
  const check=ok=>{if(!ok)throw Error('Unbound row contract');};
  const exact=law=>identity({law,order:'ascending indices',rounding:'nearest ties even'});
  const {rms,sigmoid:gate,softmax,hyper}=programs;
  check(Object.keys(programs).length===Object.keys(expressions).length);
  check(exact(rms)===nonlinearLaws.rms&&exact(gate)===nonlinearLaws.sigmoid);
  check(identity(softmax)===identity(mul(weight,['cast32',['reciprocal64',['sum64',weight]]])));
  const named=identity({operation:'Verdant.NormalizedExponential',domain:'binary32',
    args:[exp('centered'),'sum64','reciprocal64','cast32','mul32']});
  check(named===nonlinearLaws.softmax);
  check(exact(hyper)===exact(mul('scale',['sum32',mul('x',sigmoid('gate'))])));
  return Object.fromEntries(Object.entries(programs).map(([k,v])=>[k,exact(v)]));
}
