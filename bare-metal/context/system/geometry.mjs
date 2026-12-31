import {footprint as allocationPrice} from './intervals.mjs';
// Specialize a dimensioned reservation expression at link time. No token
// values, guessed routes, live pointers or inference calls enter this pass.
import assert from 'node:assert/strict';
import {footprint} from './operators.mjs';

function positive(n) {
  assert.ok(Number.isSafeInteger(n) && n>0,'invalid or overflowing extent');
  return n;
}
const axes={phase:'lanes',hidden:'lanes',streams:'count',input:'lanes',output:'lanes',copies:'count'};
const rowAxes=new Set(['input','output','copies']);

// Compile typed folds. A generator can consume its row variables only
// inside the corresponding binder. Check empty domains before evaluation.
function expression(node, scopes, dependencies, platform, pointer) {
  if(typeof node==='string') {
    assert.ok(Object.hasOwn(axes,node) && scopes.has(rowAxes.has(node)?'operands':'stages'),
      'unbound dimension');
    dependencies.add(node);
    return {unit:axes[node],run:env=>node==='phase'&&env.phase===0?0:positive(env[node])};
  }
  assert.ok(Array.isArray(node),'invalid reservation expression');
  const [op,...args]=node;
  if(op==='peak'||op==='sum') {
    const domain=op==='peak'?'stages':'operands';
    assert.ok(args.length===2 && args[0]===domain && !scopes.has(domain)
      && (domain==='stages'?scopes.size===0:scopes.has('stages')),'invalid reduction domain');
    const inner=expression(args[1],new Set([...scopes,domain]),dependencies,platform,pointer);
    return {unit:inner.unit,run:env=>env[domain].reduce((acc,row)=>{
      const n=inner.run({...env,...row});
      return op==='peak'?Math.max(acc,n):positive(acc+n);
    },0)};
  }
  if(op==='bytes') {
    assert.ok(args.length===2 && args[0]==='f32','unsupported workspace representation');
    const value=expression(args[1],scopes,dependencies,platform,pointer);
    assert.equal(value.unit,'lanes');
    return {unit:'bytes',run:env=>{
      const lanes=value.run(env);
      return lanes===0?0:positive(lanes*Float32Array.BYTES_PER_ELEMENT);
    }};
  }
  if(op==='allocate') {
    assert.equal(args.length,1);
    const allocated=allocationPrice(platform,pointer);
    const value=expression(args[0],scopes,dependencies,platform,pointer);
    assert.equal(value.unit,'bytes');
    return {unit:'bytes',run:env=>{
      const bytes=value.run(env);
      return bytes===0?0:positive(allocated(bytes));
    }};
  }
  assert.ok(args.length===2 && ['add','scale'].includes(op),'unknown reservation operation');
  const [a,b]=args.map(x=>expression(x,scopes,dependencies,platform,pointer));
  if(op==='add') {
    assert.equal(a.unit,b.unit,'mixed units');
    return {unit:a.unit,run:env=>positive(a.run(env)+b.run(env))};
  }
  assert.equal(a.unit,'count','expected multiplicity');
  return {unit:b.unit,run:env=>positive(a.run(env)*b.run(env))};
}

export function reservation(form,platform,wordBits) {
  assert.equal(form[0],'peak','missing stage peak');
  const dependencies=new Set();
  const value=expression(form,new Set(),dependencies,platform,positive(wordBits/8));
  assert.equal(value.unit,'bytes');
  assert.deepEqual([...dependencies].sort(),Object.keys(axes).sort(),'incomplete geometry');
  return (stages,hidden,streams,phase)=>positive(value.run({stages,hidden,streams,phase}));
}

// Resolve each observation's authorized operand set once. The per-position
// result is a coefficient of the as-yet unknown frontier width.
export function profiles(resolve,programs,sequence,geometry) {
  const {hidden,streams,selected,stages}=geometry;
  assert.ok(stages.length,'empty schedule');
  const regions=new Map();
  function region(key) {
    assert.ok(programs.has(key),'undefined observation');
    if(!regions.has(key))regions.set(key,new Set(footprint(programs,key)));
    return regions.get(key);
  }
  const layouts=new Map();
  function stage(index,key) {
    const required=region(key);
    const operands=[];
    for(const [role,[input,output,count,pitch]] of Object.entries(stages[index])) {
      if(!required.has(role))continue;
      assert.ok(Number.isSafeInteger(pitch)&&pitch>=0,'invalid stride');
      const copies=pitch?positive(selected):1;
      assert.ok(copies<=positive(count) && (pitch || count===1),'invalid multiplicity');
      operands.push({input:positive(input),output:positive(output),copies});
    }
    assert.ok(operands.length,'unbound observation');
    const signature=JSON.stringify(operands);
    if(!layouts.has(signature))layouts.set(signature,{operands});
    return layouts.get(signature);
  }
  const trunk=stages.slice(0,-1).map((_,i)=>stage(i,sequence.intermediate));
  const peaks={};
  // Maximum is idempotent. Equal layouts at nonadjacent layers and
  // across terminal observations have a single price at this binding.
  const prices=new Map();
  for(const [name,key] of Object.entries(sequence.terminal)) {
    const live=new Set([...trunk,stage(stages.length-1,key)]);
    for(const layout of live)if(!prices.has(layout))
      prices.set(layout,resolve([layout],hidden,streams,geometry.phase));
    peaks[name]=[...live].reduce((peak,layout)=>Math.max(peak,prices.get(layout)),0);
  }
  return {peaks,distinctLayouts:layouts.size,stages:stages.length};
}
