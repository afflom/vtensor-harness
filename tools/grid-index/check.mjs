// Reuse the differential harness (full SIMD strips, tails and invalid
// encodings) with only the generated realization replaced.
import {registerHooks} from 'node:module';
import {checkAddresses} from './addresses.mjs';
const check=new URL('../scaled/check.mjs?grid-index',import.meta.url);
const hooks=registerHooks({resolve(name,ctx,next){
  return next(ctx.parentURL===check.href&&name==='./lower.mjs'?new URL(name,import.meta.url).href:name,ctx);
}});
const {moduleBytes}=await import(check).finally(()=>hooks.deregister());
export async function exercise(){
  const {instance:{exports:e}}=await WebAssembly.instantiate(await moduleBytes());
  return {addresses:await checkAddresses(),cases:e.verify(),originalBytes:e.original_bytes(),candidateBytes:e.scaled_bytes()};
}
if(import.meta.main)console.log(JSON.stringify(await exercise()));
