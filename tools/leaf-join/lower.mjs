// Reopen the same closed host binding with a refined obligation schedule.
// Both stages compile from source. No edits to emitted JS or WASM.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
export {extra,fields} from './definition.mjs';
const parent=new URL('../direct/lower.mjs?leaf-join',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==parent.href)return result;
  const source=replace(Buffer.from(result.source).toString().replaceAll('?direct','?direct-leaf-join').replaceAll("from './definition.mjs'",
    "from '../leaf-join/definition.mjs'"),'    modules(b){','    modules(b){definition.modules(b);');
  return {...result,source};
}});
const pass=await import(parent).finally(()=>hook.deregister());
export const {prelude,plan,owner,lane,ingress,transport}=pass;
