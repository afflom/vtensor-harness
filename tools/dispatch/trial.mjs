// Counterbalance the outer and inner positions while keeping every
// observation in chronological order, including cold process launches.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const driver=new URL('../interleave/trial.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==driver.href)return result;
  const source=Buffer.from(result.source).toString();
  const old='for(const file of [candidate,control,control,candidate])';
  assert.equal(source.split(old).length,2);
  return {...result,source:source.replace(old,
    'for(const file of [candidate,control,control,candidate,control,candidate,candidate,control])')};
}});
await import('../scaled/trial.mjs');
