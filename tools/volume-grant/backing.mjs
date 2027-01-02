// Isolate the automation launcher's effect on the unchanged published app.
// Never retain process arguments or change settings in the user's browser.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {statfsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {replace} from '../ready/lower.mjs';

const [work,folder,mode,out]=process.argv.slice(2);
assert(['automation','chromium'].includes(mode));
const target=new URL('../package-source/chat.mjs?headers',import.meta.url);
const capacity=dir=>{
  const {type,bsize,bavail}=statfsSync(dir);
  return {type,availableBytes:bsize*bavail};
};
const initial={shared:capacity('/dev/shm'),temporary:capacity(tmpdir())};
let installed=false;
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==target.href)return r;
  let s=Buffer.from(r.source).toString();
  s=replace(s,'browser=await chromium.launch();',`
    const option='--disable-dev-shm-usage';
    const automation=${mode==='automation'};
    browser=await chromium.launch(automation?{}:{ignoreDefaultArgs:[option]});
    const session=await browser.newBrowserCDPSession();
    const disabled=(await session.send('Browser.getBrowserCommandLine')).arguments.includes(option);
    await session.detach();
    assert.equal(disabled,automation);
    const backing={disabled,version:browser.version(),initial:${JSON.stringify(initial)}};
  `);
  s=replace(s,'appMs:selected-opened,','backing,appMs:selected-opened,');
  installed=true;
  return {...r,source:s};
}});
process.argv=[...process.argv.slice(0,2),work,folder,'control',out];
await import('../headers/trial.mjs').finally(()=>hook.deregister());
assert(installed);
