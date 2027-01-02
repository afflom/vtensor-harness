// Specialize the existing worker diagnostics at the source boundary only.
// The unmodified production UI is measured separately in trial.mjs.
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import {compile} from './site.mjs';
const [work,arm,task,,folder]=process.argv.slice(2);
assert(arm==='control'&&folder&&['gap','damage','lifecycle','prefill'].includes(task));
const base='examples/main/.build/ui/apps/chat/src/lib/wllama/';
assert.equal(readFileSync(join(work,arm,base,'whole-source.mjs'),'utf8'),compile().module);
const url=new URL('../cover/trial.mjs?occupancy',import.meta.url);
let installed=false;
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  const a=s.indexOf("  if(folder){"),b=s.indexOf("  edit('const snapshot",a);
  assert(a>0&&b>a);
  const routes=['whole-source','package-source','image-source','volume'].map(name=>
    JSON.stringify('/'+name+'.mjs')+':'+JSON.stringify(base+name+'.mjs')).join(',');
  s=s.slice(0,a)+`
  edit("'/runtime.js': 'esm/index.js',",${JSON.stringify(routes+", '/runtime.js': 'esm/index.js',")});
  edit('type=file multiple','type=file webkitdirectory');
  edit('setInputFiles(filenames)','setInputFiles('+JSON.stringify(resolve(folder))+')');
  edit("const blobs = [...document.querySelector('input').files];",\`
    const {folder:open}=await import('./whole-source.mjs');
    const {source:local,metadataBytes}=await open((await import('./startup.mjs')).deployment.defaultModel,
      [...document.querySelector('input').files],\${JSON.stringify(pin)});
    if(metadataBytes!==0)throw Error('Unexpected metadata read');
    const blobs=await local.open();\`);
  `+s.slice(b);
  s=replace(s,'volume:!!folder','volume:false');
  installed=true;
  return {...r,source:s};
}});
await import('../coefficient-grant/probe.mjs').finally(()=>hook.deregister());
assert(installed);
