// Rebuild an independently ordered expression through the public compiler.
// Names select fixture edits only. The executor receives ordinary lowered IR.
import {lower} from '../src/prism/transform.mjs';
import assert from 'node:assert/strict';

export function relinearize(description,moves){
  const {labels}=description,spec=description.expression();
  const order=labels.map((_,i)=>i);
  for(const [source,after] of moves){
    const from=labels.indexOf(source),to=labels.indexOf(after);
    assert.ok(from>=0&&to>=0&&from!==to);
    order.splice(order.indexOf(from),1);
    order.splice(order.indexOf(to)+1,0,from);
  }
  const remap=new Map(order.map((old,i)=>[old,i]));
  const rebind=r=>r.step===undefined?r:{...r,step:remap.get(r.step)};
  spec.steps=order.map(i=>{
    const s=spec.steps[i];
    return {...s,args:s.args.map(rebind),...(s.select?{select:rebind(s.select)}:{})};
  });
  spec.successors=spec.successors.map(rebind);
  const program=lower(spec);
  assert.equal(program.definition,description.program.definition);
  assert.deepEqual(program.plan.map(o=>o.key),order.map(i=>description.program.plan[i].key));
  const names=order.map(i=>labels[i]);
  assert.notDeepEqual(names,labels);
  return {program,labels:names,axes:description.axes,contraction:description.contraction,laws:description.laws};
}
export const moves={
  qwen:[['hc_attn.scatter','hc_attn.gate'],['hc_ffn.scatter','hc_ffn.product'],
    ['q.unit','memory'],['z.sigmoid','q.unit']],
  muse:[['self_attn.gate_proj','input_layernorm'],['attn.sigmoid','self_attn.gate_proj'],
    ['self_attn.v_proj','q.heads']]
};
