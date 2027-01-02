// Rebind just the producer in the unmodified grant sweep. Its independent
// reference, invalid-input cases, sentinel storage and folds remain sealed.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

let binding;
async function load(){
  const url=new URL('../coefficient-grant/oracle.mjs?packed-order',import.meta.url);
  let bound=false;
  const hooks=registerHooks({resolve(specifier,context,next){
    if(context.parentURL===url.href&&specifier==='./lower.mjs'){
      bound=true;
      return next(new URL('./lower.mjs',import.meta.url).href,context);
    }
    return next(specifier,context);
  }});
  try{
    const {oracle:sweep}=await import(url.href);
    assert(bound);
    return sweep;
  }finally{hooks.deregister();}
}
export async function oracle(){
  const sweep=await (binding??=load());
  return sweep();
}
if(import.meta.main)console.log(JSON.stringify(await oracle()));
