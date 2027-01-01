// Qualify the new startup binding against its compiler and project only the
// unchanged numerical obligations onto the preceding lifecycle experiment.
import {registerHooks} from 'node:module';
import {resolve,join} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import reference from '../../prism/interleave/lifecycle.json' with {type:'json'};
import {lower} from './site.mjs';
import {verifySample as previous} from '../interleave/observe.mjs';
const {compiled,...binding}=await lower();
const old=reference.binding;
assert.deepEqual(binding,{...old,fixedProof:binding.fixedProof,modules:{...old.modules,startup:binding.modules.startup}});
assert.notEqual(binding.modules.startup,old.modules.startup);
const dir=resolve(process.argv[2]);
assert.deepEqual(JSON.parse(readFileSync(join(dir,'pins.json'))),{proof:reference.worker,binding});
for(const [name,text] of Object.entries(compiled))
  assert.equal(readFileSync(join(dir,'examples/main/overlay/src/lib/wllama',name+'.mjs'),'utf8'),text);

const driver=new URL('../continuous/measure.mjs',import.meta.url);
registerHooks({resolve(name,ctx,next){
  if(ctx.parentURL===driver.href){
    if(name===new URL('../pins/site.mjs',import.meta.url).href)
      return next(new URL('./site.mjs',import.meta.url).href,ctx);
    if(name===new URL('../interleave/observe.mjs',import.meta.url).href)
      return next(new URL('./observe.mjs',import.meta.url).href,ctx);
  }
  return next(name,ctx);
}});
await import('../interleave/suite.mjs');
const measured=JSON.parse(readFileSync(process.argv[3]));
assert.deepEqual(measured.binding,binding);
previous({...measured,binding:old});
