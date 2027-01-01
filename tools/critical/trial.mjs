import {registerHooks} from 'node:module';
import {trial} from '../arrival/trial.mjs';
import {replace} from '../ready/lower.mjs';
import {dimensions} from '../interleave/observe.mjs';
// Capture existing receipt fields after completion. Do not instrument
// the numerical image, issue callbacks or alter admission.
const driver=new URL('../pins/trial.mjs',import.meta.url);
const fields=[...dimensions,'otherSourceBytes'];
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==driver.href)return r;
  return {...r,source:replace(Buffer.from(r.source).toString(),'output.routingWidth,traffic:',
    'output.routingWidth,...Object.fromEntries('+JSON.stringify(fields)+'.map(k=>[k,receipt.costs[k]])),traffic:')};
}});
await trial(import.meta.url,process.argv[5]==='mirror'?process.argv[2]:process.argv[3]);
