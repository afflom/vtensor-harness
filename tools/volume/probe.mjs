// Exercise the existing release probes. The browser receives the image
// and the two compiled metadata files, never a source checkpoint path.
import {registerHooks} from 'node:module';
import {join,resolve} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [build,out,volume,map,mode]=process.argv.slice(2);
const entries=new Map([['lifecycle','../linear-use/lifecycle.mjs'],['stream','../ready/stream.mjs'],
  ['withdraw','../interleave/withdraw.mjs'],['damage','../ready/stream.mjs']]);
assert(entries.has(mode));
const pin=JSON.parse(readFileSync(join(out,'pin.json')));
const files=[volume,join(map,'catalog.json'),join(map,'headers.bin')].map(x=>resolve(x));
assert.deepEqual(readFileSync(join(build,'volume.mjs')),readFileSync('src/prism/volume.mjs'));
const query=mode==='withdraw'?'cancel':mode==='damage'?'stream':mode;
const target=new URL('../probe-browser.mjs?'+query,import.meta.url);
const log=join(out,mode+'-mount.json');
process.argv=[...process.argv.slice(0,2),build,join(out,mode+'.json')];
let installed=false;
registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==target.href)return result;
  let source=Buffer.from(result.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  edit("'/runtime.js': 'esm/index.js',","'/volume.mjs':'volume.mjs', '/runtime.js': 'esm/index.js',");
  edit('setInputFiles(filenames)','setInputFiles('+JSON.stringify(files)+')');
  edit('const blobs = [...document.querySelector(\'input\').files];',`
    const {mountVolume}=await import('./volume.mjs');
    let [image,catalog,volumeHeaders]=document.querySelector('input').files;
    if(${mode==='damage'}){
      const plan=JSON.parse(await catalog.text());
      const [[start]]=plan.shards[0].runs;
      const byte=new Uint8Array(await image.slice(start,start+1).arrayBuffer());
      byte[0]^=1;
      image=new Blob([image.slice(0,start),byte,image.slice(start+1)]);
    }
    const before=performance.now();
    const blobs=await mountVolume(model,image,catalog,volumeHeaders,${JSON.stringify(pin)});
    console.log('volume-receipt '+JSON.stringify({mountMs:performance.now()-before,
      imageBytes:image.size,catalogBytes:catalog.size,headerBytes:volumeHeaders.size,views:blobs.map(b=>b.size)}));
  `);
  edit("if (trace) trace(m.text());",`if(m.text().startsWith('volume-receipt '))
      writeFileSync(${JSON.stringify(log)},m.text().slice('volume-receipt '.length)+'\\n',{flag:'wx'});
    if (trace) trace(m.text());`);
  installed=true;
  return {...result,source:"import {writeFileSync} from 'node:fs';\n"+source};
}});
if(mode==='damage'){
  await assert.rejects(import(entries.get(mode)),/Fixed extent identity mismatch/);
  writeFileSync(join(out,'damage.json'),JSON.stringify({rejected:'Fixed extent identity mismatch',
    kind:'first logical payload byte',catalog:pin.catalog})+'\n',{flag:'wx'});
}else await import(entries.get(mode));
assert(installed);
assert.equal(JSON.parse(readFileSync(log)).imageBytes,pin.volume.size);
