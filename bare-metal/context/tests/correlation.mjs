// A second definition for the grouped stream ABI. Each output accumulates
// value vectors weighted by an unrectified correlation. Its sole carry
// counts observations. The terminal port applies a coordinate gain.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
import {streams} from '../system/streams.mjs';
import {maps} from '../system/numerics.mjs';
const {admit,kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
const read=name=>admit(JSON.parse(readFileSync('system/'+name+'.json'))).execution;
const model=read('decoder');
const arithmetic=read('arithmetic');
const spec=model.streams.reduce;
spec.projection=['gate','query'];
spec.state=[['count','zero',['law.pool','count','one']]];
spec.bindings=[
  ['correlation',['fold','lanes','partial','zero',
    ['law.accumulate','partial',['at','query','lanes'],['decode',['at','key','lanes']]]]]
];
spec.transition=['map.weighted','value',['law.product','correlation','factor']];
spec.finish=['map.mean','count','gate'];
model.maps={
  weighted:[['half','scalar'],['accumulate',0,1,2]],
  mean:[['scalar','row'],['product',['normalize',0,1],2]]
};
console.log(maps(model.maps,arithmetic));
console.log(streams(model,arithmetic,kappa).stream);
