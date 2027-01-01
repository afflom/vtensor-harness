// Scope the existing release validators to one explicitly selected control.
// Historical imports retain their original module identities.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
const url=name=>new URL(name,import.meta.url).href;
const release=url('../../prism/linear-use/lifecycle.json');
const {default:parent}=await import(release,{with:{type:'json'}});
const {default:site}=await import('../../prism/linear-use/site.json',{with:{type:'json'}});
const {default:choice}=await import('../../prism/linear-use/selection.json',{with:{type:'json'}});
const image=parent.wasmSha256;
assert.equal(choice.decision.selected,image);
assert(choice.decision.eligible);
assert.deepEqual(Object.keys(site).filter(k=>k.endsWith('.wasm')).map(k=>site[k]),[image]);

const comparison=url('../column-domain/verify.mjs');
const assessment=url('../scaled/verify.mjs');
const trial=url('../interleave/trial.mjs');
const tag='?control='+identity(parent);
const host=url('../../prism/settle/lifecycle.json');
const earlier=url('../../prism/joins/lifecycle.json');
const routes=new Map([[comparison+tag,host],[assessment+tag,earlier],[trial,host]]);
export function bind(){
  const resolved=new Set();
  const hook=registerHooks({resolve(name,ctx,next){
    const result=next(name,ctx);
    const from=ctx.parentURL;
    if(from===comparison+tag&&result.url===assessment)return {...result,url:assessment+tag};
    if(routes.has(from)&&result.url===routes.get(from)){
      resolved.add(from);
      return {...result,url:release};
    }
    return result;
  }});
  return {hook,resolved};
}
export async function prices(){
  const {hook,resolved}=bind();
  try{
    const {compare}=await import(comparison+tag);
    assert(resolved.has(comparison+tag)&&resolved.has(assessment+tag));
    return compare;
  }finally{hook.deregister();}
}
if(import.meta.main){
  assert.equal(createHash('sha256').update(readFileSync(process.argv[3])).digest('hex'),image);
  const {hook,resolved}=bind();
  // Sample cumulative stall intervals outside both request clocks.
  // The host pressure domains can overlap and include unrelated tasks.
  const sample=registerHooks({load(path,ctx,next){
    const result=next(path,ctx);
    if(path!==trial)return result;
    const source=replace(Buffer.from(result.source).toString(),
      'const snapshot=()=>({load:loadavg(),free:freemem()});',
      "import {snapshot} from '../residual/pressure.mjs';");
    return {...result,source};
  }});
  try{
    await import('../grid-index/trial.mjs');
    assert(resolved.has(trial));
  }finally{sample.deregister();hook.deregister();}
}
