// Supply the same independent packed input, scale rejection and ordered
// fold sweep. Compare reconstructed coefficient fields at every coordinate.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {coordinates} from '../interleave/lower.mjs';

let binding;
async function load(){
  const url=new URL('../coefficient-grant/oracle.mjs?factor',import.meta.url);
  const {order,bytes}=coordinates();
  let producer=false,fields=false;
  const hooks=registerHooks({resolve(specifier,context,next){
    if(context.parentURL===url.href&&specifier==='./lower.mjs'){
      producer=true;
      return next(new URL('./lower.mjs',import.meta.url).href,context);
    }
    return next(specifier,context);
  },load(path,ctx,next){
    const result=next(path,ctx);
    if(path!==url.href)return result;
    let source=Buffer.from(result.source).toString();
    source=replace(source,'slot.coefficients.fill(i16::MIN);',
      'slot.coefficients.fill(i8::MIN); slot.factors.fill(i16::MIN);');
    source=replace(source,'assert_eq!(l.coefficients,r.coefficients);',`
    for (g,reference) in l.coefficients.chunks_exact(${bytes}).enumerate(){
        let factor=r.factors[g];
        assert_ne!(factor,i16::MIN);
        for (j,lane) in [${order.join(',')}].into_iter().enumerate(){
            let coefficient=r.coefficients[g*${bytes}+lane];
            assert_ne!(coefficient,i8::MIN);
            assert_eq!(reference[j],i16::from(coefficient)*factor);
        }
    }`);
    fields=true;
    return {...result,source};
  }});
  try{
    const {oracle:sweep}=await import(url.href);
    assert(producer&&fields);
    return sweep;
  }finally{hooks.deregister();}
}
export async function oracle(){
  const sweep=await (binding??=load());
  return sweep();
}
if(import.meta.main)console.log(JSON.stringify(await oracle()));
