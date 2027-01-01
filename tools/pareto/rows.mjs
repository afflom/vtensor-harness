// Resolve the actual linked table for both artifacts. Compare each retained
// realization (including the candidate reference) with the control. No
// dictionary grant is supplied to the projected image.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {resolve} from './frontier.mjs';
const plan=resolve();
const oracle=new URL('../strip/quotes.mjs',import.meta.url);
registerHooks({load(url,context,next){
  const r=next(url,context);
  if(url!==oracle.href)return r;
  let source=Buffer.from(r.source).toString();
  function substitute(input,replacement){
    assert.equal(source.split(input).length,2,input);
    source=source.replace(input,()=>replacement);
  }
  substitute('const {programs,incumbent}=witnesses();',
    'const {incumbent}=witnesses();const programs='+JSON.stringify(plan.programs)+';');
  substitute('const grantBytes=grant(imports.env.memory,entries);',
    'const grantBytes=entries.some(e=>/^prism_lookup_/.test(e))?grant(imports.env.memory,entries):0;');
  return {...r,source};
}});
await import(oracle.href);
