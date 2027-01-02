// Reuse the measured loader comparison including the checksum oracle,
// Chromium process boundaries and clocks. The fixed receiver is unchanged.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
const url=new URL('../cover/trial.mjs?assembly',import.meta.url);
const [root,arm,task,out,folder]=process.argv.slice(2);
assert(folder&&['prefill','stream','lifecycle','gap','damage'].includes(task));
let installed=false;
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit("from './site.mjs';","from '../assembly/lower.mjs';");
  edit("lower(original,read('layout'),read('cover'))","lower(original)");
  edit("if(folder)copyFileSync('src/prism/volume.mjs',join(build,'volume.mjs'));",`
    if(candidate)assert.equal(readFileSync(join(build,'volume.mjs'),'utf8'),lower(original).volume);
    else copyFileSync('src/prism/volume.mjs',join(build,'volume.mjs'));`);
  edit("const settle=candidate?'reader.settleFixed()':'0';","const settle='0';");
  const a=s.indexOf('    if(${task==='),b=s.indexOf('    const snapshot = await verifiedSnapshot({',a);
  assert(a>=0&&b>a);
  edit(s.slice(a,b),'');
  edit('const blobs=await mountVolume(model,...document.querySelector(\'input\').files,',`
      let [image,catalog,headers]=document.querySelector('input').files;
      if(\${task==='gap'}){
        const plan=JSON.parse(await catalog.text());
        const [[start]]=plan.shards[0].runs;
        const byte=new Uint8Array(await image.slice(start,start+1).arrayBuffer());
        byte[0]^=1;
        image=new Blob([image.slice(0,start),byte,image.slice(start+1)]);
      }
      const blobs=await mountVolume(model,image,catalog,headers,`);
  edit("const {output}=read('layout');","const {output}=JSON.parse(readFileSync('prism/cover/layout.json'));");
  edit("const entered=performance.now();",`const entered=performance.now();
    let since=entered,longest=0,frames=0,ticket;
    function pulse(){
      const now=performance.now();
      longest=Math.max(longest,now-since);since=now;
    }
    function frame(){pulse();frames++;ticket=requestAnimationFrame(frame);}
    ticket=requestAnimationFrame(frame);`.replaceAll("\n"," "));
  edit("const checked=performance.now();","const checked=performance.now();cancelAnimationFrame(ticket);pulse();");
  edit('const times={mountMs:', 'const times={frames,longest,mountMs:');
  if(task==='damage')edit('const headers=new Map(', 'const frameHeaders=new Map(');
  if(task==='damage')edit('>=headers.get(', '>=frameHeaders.get(');
  installed=true;
  return {...r,source:s};
}});
await import(url).finally(()=>hook.deregister());
assert(installed);
