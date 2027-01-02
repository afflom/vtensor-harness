// The released cancellation fixture, driven by the actual image grant.
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};

const packageDir=process.argv.pop();
const files=['prism.img','site/catalog.json','site/headers.bin'].map(p=>resolve(packageDir,p));
const entry=new URL('../probe-browser.mjs?cancel',import.meta.url);
let mounted=false;
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==entry.href)return r;
  let s=Buffer.from(r.source).toString();
  s=replace(s,"'/runtime.js': 'esm/index.js',","'/volume.mjs':'volume.mjs','/runtime.js':'esm/index.js',");
  s=replace(s,'setInputFiles(filenames)','setInputFiles('+JSON.stringify(files)+')');
  s=replace(s,"const blobs = [...document.querySelector('input').files];",
    "const blobs=await (await import('./volume.mjs')).mountVolume(model,...document.querySelector('input').files,"+JSON.stringify(pin)+");");
  s=replace(s,'chromium.launch({ headless: true })',
    "chromium.launch({headless:true,ignoreDefaultArgs:['--disable-dev-shm-usage']})");
  mounted=true;
  return {...r,source:s};
}});
await import('../cover/withdraw.mjs').finally(()=>hook.deregister());
assert(mounted);
