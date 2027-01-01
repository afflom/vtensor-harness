// Instantiate the sealed pricing compiler, diagnostics and accounting
// against one projection of the admitted relation. Keep historical imports
// unmodified, including when both verifiers run in the same process.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {admitted} from '../prices/demand.mjs';
import {resolve} from './frontier.mjs';

const root=new URL('../',import.meta.url);
const local=['prices/lower','prices/observe','acquired/lower','acquired/observe','acquired/diagnostic'];
const url=name=>new URL(name+'.mjs',root).href;
const instances=new Set(local.map(name=>url(name)+'?frontier'));
const plan=resolve();
// Only parameters supplied by the C caller need a projected ABI. Locally
// constructed rows simply cease to participate in the generated reductions.
const signature=admitted().split('extern "C" void prism_quoted_tile')[1].split('    using shape')[0];
const parameters=signature.slice(1,signature.indexOf(')')).split(',').map(p=>p.trim());
export const removed=parameters.flatMap((param,index)=>{
  const name=param.match(/^prism_row \* (\w+)$/)?.[1];
  return name&&Object.hasOwn(plan.frontier.dominated,name)?[{index,name,param}]:[];
});
const instance=registerHooks({
  resolve(specifier,context,next){
    const r=next(specifier,context);
    if(instances.has(context.parentURL)&&instances.has(r.url+'?frontier'))return {...r,url:r.url+'?frontier'};
    return r;
  },
  load(path,context,next){
    const r=next(path,context);
    if(path!==url('prices/lower')+'?frontier')return r;
    let source=Buffer.from(r.source).toString();
    const input='const plan=witnesses(source);';
    assert.equal(source.split(input).length,2);
    source=source.replace(input,()=>`const original=witnesses(source);
      const plan=${JSON.stringify(plan)};
      assert.equal(original.key,plan.frontier.operation);`);
    if(removed.length){
      const marker="const [signature]=body.split('    using shape');";
      assert.equal(source.split(marker).length,2);
      const projected=removed.reduce((s,p)=>s.replace(', '+p.param,''),signature);
      source=source.replace(marker,()=>'const signature='+JSON.stringify(projected)+';');
    }
    return {...r,source};
  }
});
export const {lower}=await import('../acquired/lower.mjs?frontier');
export const {history,account}=await import('../acquired/observe.mjs?frontier');
if(import.meta.main)await import('../acquired/diagnostic.mjs?frontier');
instance.deregister();
