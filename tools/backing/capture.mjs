import {registerHooks} from 'node:module';
import {copyFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import {finish} from './observe.mjs';

const [build,out]=process.argv.slice(2).map(p=>resolve(p));
const target=new URL('../probe-browser.mjs?stream',import.meta.url).href;
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==target)return r;
  let s=Buffer.from(r.source).toString();
  s=replace(s,"if (sample) await page.exposeFunction('sample', sample);",
    "await page.exposeFunction('sample', index=>record(browser,index));");
  s=s.replaceAll('await window.sample();','await window.sample(requests.length);');
  return {...r,source:"import {record} from '../tools/backing/observe.mjs';\n"+s};
}});
copyFileSync('src/prism/volume.mjs',join(build,'volume.mjs'));
writeRecord(join(out,'pin.json'),pin);
try{await import('../incidence/capture.mjs');}
finally{hook.deregister();}
finish();
