import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';

if(import.meta.main){
  const target=new URL('../probe-browser.mjs?coverage',import.meta.url);
  const [,arm,workload,dest]=process.argv.slice(2);
  assert.equal(arm,'control');
  assert(['prefill','stream'].includes(workload));
  let installed=false;
  const hook=registerHooks({load(path,ctx,next){
    const r=next(path,ctx);
    if(path!==target.href)return r;
    let s=Buffer.from(r.source).toString();
    const edit=(a,b)=>{s=replace(s,a,b);};
    edit('chromium.launch({ headless: true })',"chromium.launch({ headless: true,ignoreDefaultArgs:['--disable-dev-shm-usage'] })");
    edit('const output = await page.evaluate(',
      'const finish=await observe(browser,page,'+JSON.stringify(dest)+');const output = await page.evaluate(');
    edit('if (allocationFailures.length)','await finish();if (allocationFailures.length)');
    edit('const info = w.getLoadedContextInfo();',"performance.mark('prism:ready');await window.prismClock('prism:ready');const info = w.getLoadedContextInfo();");
    edit('firstMs = performance.now() - start;', "firstMs = performance.now() - start;performance.mark('prism:first');await window.prismClock('prism:first');");
    edit('await w.exit();',"performance.mark('prism:done');await window.prismClock('prism:done');await w.exit();");
    installed=true;
    return {...r,source:'import {observe} from "./live-columns/observe.mjs";\n'+s};
  }});
  await import('../occupancy/probe.mjs').finally(()=>hook.deregister());
  assert(installed);
}
