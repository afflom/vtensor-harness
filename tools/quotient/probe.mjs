// Attach the existing dispatch observation to one complete fresh prompt.
// The instrumented artifact is deliberately excluded from latency decisions.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const diagnostic=new URL('../dispatch/diagnostic.mjs',import.meta.url);
const driver=new URL('../interleave/trial.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==diagnostic.href&&url!==driver.href)return r;
  let text=Buffer.from(r.source).toString();
  const edit=(a,b)=>{text=replace(text,a,b);};
  if(url===diagnostic.href){
    edit('./lower.mjs','../quotient/lower.mjs');
    edit('probe-browser.mjs?lifecycle','probe-browser.mjs?coordinates');
    edit('../prices/suite.mjs','../interleave/trial.mjs');
  }else{
    edit('prism/pins/lifecycle.json','prism/settle/lifecycle.json');
    edit("import {fields} from '../pins/telemetry.mjs';",
      "import {fields as base} from '../pins/telemetry.mjs';import {fields as extra} from '../settle/lower.mjs';const fields={...base,...extra};");
    edit('[candidate,control,control,candidate]','[candidate]');
    edit('const run={...pick','const run={support:result.dispatch,...pick');
    edit('verifyRun(run,parent.runs.prefill);','verifyRun(run,parent.runs.prefill);assert(run.support);');
  }
  return {...r,source:text};
}});
await import(diagnostic);
