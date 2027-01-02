import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
const entry=new URL('../image-grant/probe.mjs',import.meta.url);
const trial=new URL('../cover/trial.mjs?occupancy',import.meta.url);
const [,arm,,,folder]=process.argv.slice(2);
const cached=!folder;
const occupancy=new URL('../occupancy/probe.mjs',import.meta.url);
const seen=new Set();
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path===occupancy.href&&cached){
    const source=replace(Buffer.from(r.source).toString(),'includes(arm)&&folder&&','includes(arm)&&!folder&&');
    return {...r,source};
  }
  if(path!==entry.href&&path!==trial.href)return r;
  seen.add(path);
  let s=Buffer.from(r.source).toString();
  const edit=(from,to)=>{s=replace(s,from,to);};
  if(path===entry.href){
    edit("import {build} from './site.mjs';","import {build} from '../volume-grant/site.mjs';");
    edit('../image-grant/site.mjs','../volume-grant/site.mjs');
    edit("{...original,'weight-reader':(await compile()).compiled['weight-reader']}","(await compile()).compiled");
  }else{
    edit("if(folder)copyFileSync('src/prism/volume.mjs',join(build,'volume.mjs'));",
      "if(candidate)assert.equal(readFileSync(join(build,'volume.mjs'),'utf8'),compiled.volume);");
    edit('if(folder){','if(candidate||folder){');
    edit("    edit('setInputFiles(filenames)'","    if(folder)edit('setInputFiles(filenames)'");
    edit('    edit("const blobs = [...document','    if(folder)edit("const blobs = [...document');
    if(arm==='candidate'&&!cached)edit("blobs[0]=new Blob([data,blobs[0].slice(1)]);",
      "blobs[0]=(await import('./volume.mjs')).views.join([new Uint8Array(data),blobs[0].slice(1)]);");
  }
  return {...r,source:s};
}});
await import(entry).finally(()=>hook.deregister());
assert.equal(seen.size,2);
