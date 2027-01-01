// Reify only magnitudes, preserving the reduction tree of each admitted
// equation. Neither an interchangeable machine program nor a rounding law
// follows from equality of these upper bounds.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
import {representations} from '../system/fields.mjs';

const {admit,kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
const read=name=>JSON.parse(readFileSync(name));
const spec=admit(read('system/decoder.json')).execution;
const {projection}=admit(read('system/console.json')).execution;
const {units}=representations(spec.representations,projection);
const {bindings,equations,realization}=spec.integer;
const records=read(join(process.argv[2],'carriers.json'));
function bits(type){
  const match=/^i([1-9][0-9]*)$/.exec(type);
  assert(match);
  return BigInt(match[1]);
}
const magnitude=1n << (bits(realization.operand)-1n);
function lower(form,graph,bounds){
  const free=[form.free].flat();
  const axes=new Map(free.map((id,i)=>[id,i]));
  const seen=new Set(),claimed=new Set(axes.values());
  assert.equal(axes.size,free.length);
  const used=new Set(axes.keys());
  function walk([op,a,...rest]){
    if(op==='read'){
      assert(!seen.has(a)&&bounds.has(a));
      seen.add(a);
      const ports=graph.incidence[a];
      assert.equal(ports.length,rest.length);
      for(const [i,id] of rest.entries()){
        assert(axes.has(id));
        const slot=ports[i];
        if(axes.get(id)===null){
          assert(Number.isSafeInteger(slot)&&slot>=0&&slot<graph.shape.length&&!claimed.has(slot));
          claimed.add(slot);
          axes.set(id,slot);
        }
        assert.equal(axes.get(id),slot);
      }
      const bound=bounds.get(a);
      return ['(.input '+bound+')',bound];
    }
    assert.equal(rest.length,1);
    if(op==='mul'){
      const [x,m]=walk(a), [y,n]=walk(rest[0]);
      return ['(.product '+x+' '+y+')',m*n];
    }
    assert.equal(op,'sum');
    assert(!used.has(a));
    used.add(a);
    axes.set(a,null);
    const [sub,bound]=walk(rest[0]);
    const n=graph.shape[axes.get(a)];
    assert(Number.isSafeInteger(n)&&n>0);
    axes.delete(a);
    return ['(.reduce '+n+' '+sub+')',BigInt(n)*bound,{count:String(n),operand:sub}];
  }
  const result=walk(form.value);
  assert.equal(used.size,graph.shape.length);
  assert.deepEqual(seen,new Set(bounds.keys()));
  assert.deepEqual(seen,new Set(Object.keys(graph.incidence)));
  assert.equal(result[1].toString(),graph.maximum);
  return result;
}

const template=readFileSync(new URL('./reduction.lean.in',import.meta.url),'utf8').trimEnd();
const programs=new Map(),covered=new Set(),uses=[];
for(const [tag,unit] of units){
  if(!unit.integer)continue;
  const {plan}=records[tag];
  const form=equations[bindings[unit.basis]];
  const bounds=new Map([['weight',magnitude],['activation',magnitude]]);
  if(unit.integer.gain!==undefined)bounds.set('gain',BigInt(unit.integer.gain));
  const [term,maximum,reduction]=lower(form,plan.graph,bounds);
  const width=bits(plan.result);
  const id=kappa(Buffer.from(JSON.stringify([term,String(width)]))).split(':').at(-1);
  assert.match(id,/^[a-f0-9]+$/);
  assert(reduction,'absolute contributions require a reduction');
  const {count,operand}=reduction;
  uses.push({tag:String(tag),id,maximum:String(maximum),width:String(width),count});
  const values={id,term,maximum,count,operand,width};
  const code=template.replace(/@(\w+)@/g,(_,key)=>{
    assert(Object.hasOwn(values,key));
    return String(values[key]);
  });
  if(programs.has(id))assert.equal(programs.get(id),code);
  programs.set(id,code);
  covered.add(String(tag));
  const altered=structuredClone(plan.graph);
  altered.maximum=String(maximum+1n);
  assert.throws(()=>lower(form,altered,bounds));
  const renamed=structuredClone(plan.graph);
  renamed.incidence.activation[0]=plan.graph.shape.length;
  assert.throws(()=>lower(form,renamed,bounds));
  const incomplete=new Map(bounds);
  incomplete.delete('weight');
  assert.throws(()=>lower(form,plan.graph,incomplete));
}
assert(programs.size);
assert.deepEqual(covered,new Set(Object.keys(records)));
if(process.argv.includes('--certificate'))console.log(JSON.stringify({uses,body:[...programs.values()].join('\n\n')}));
else console.log('import Magnitude\nopen Magnitude\n'+[...programs.values()].join('\n\n'));
