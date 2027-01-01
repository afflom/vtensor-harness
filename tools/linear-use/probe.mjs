// Feed both existing workloads to the very same diagnostic image.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const diagnostic=new URL('../dispatch/diagnostic.mjs',import.meta.url);
const trial=new URL('../interleave/trial.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==diagnostic.href&&url!==trial.href)return r;
  let source=Buffer.from(r.source).toString();
  const edit=(a,b)=>{source=replace(source,a,b);};
  if(url===diagnostic.href){
    edit('./lower.mjs','../linear-use/meter.mjs');
    edit('probe-browser.mjs?lifecycle','probe-browser.mjs?coordinates');
    edit('../prices/suite.mjs','../grid-index/trial.mjs');
    edit('../continuous/measure.mjs','../interleave/trial.mjs');
    edit('runs[name]={scores,dispatch:result.dispatch,','const run={support:result.dispatch,...pick');
    edit('runs[name]={scores,','const run={...pick');
  }else edit('[candidate,control,control,candidate]','[candidate]');
  return {...r,source};
}});
await import(diagnostic);
