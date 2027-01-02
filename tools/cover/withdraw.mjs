// Replay the existing active + waiting cancellation with the same receiver
// join that the chat application uses before it publishes readiness.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const probe=new URL('../probe-browser.mjs?cancel',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==probe.href)return r;
  const load='await w.loadModel(weights, { ...options, readWeight: reader.send });';
  return {...r,source:replace(Buffer.from(r.source).toString(),load,load+'reader.settleFixed();')};
}});
await import('../interleave/withdraw.mjs').finally(()=>hook.deregister());
