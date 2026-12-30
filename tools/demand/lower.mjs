// Specialize the host's existing vRAM mixed-read loop for an immutable
// source generation and its already-reserved, distinct missing payloads.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,symlinkSync,copyFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import program from '../../prism/demand/read.json' with {type:'json'};

const read=file=>readFileSync(file,'utf8');
function change(text,from,to){
  assert(from&&text.split(from).length===2,'unexpected read boundary '+from);
  return text.replace(from,()=>to);
}
export function lower(){
  const host=read('src/host/weight-reader.mjs');
  assert.equal(kappa(readFileSync('dist/harness.wasm')),program.host);
  assert.equal(kappa(Buffer.from(program.wasm,'base64')),program.program);
  const loop=host.slice(host.indexOf('const prev = runs.at(-1);'),host.indexOf("throw Error('Invalid vRAM mixed read');")+"throw Error('Invalid vRAM mixed read');".length);
  assert(loop.includes('kernels.'+program.name+'('));
  let s=read('src/prism/gather.mjs');
  const old=s.slice(s.indexOf('      const blob=proof?.blob'),s.indexOf('  let hashMicros'));
  s=change(s,old,`      spans.set(payload,{relative,proof});
    }
  }
  const keys = [...spans.keys()];
  const runs = [];
  // Only touches already authorized by reserve(). The source and tensor
  // are constant here, and no resident or undisclosed gap may be read.
  const slotBytes = keys.length * stride;
  for(const part of spans.values()){
    const start=part.relative, length=stride, ordinal=start/stride, resident=null;
    ${loop}
  }
  for(const run of runs){
    const blob=Blob.prototype.slice.call(source,run.start,run.start+run.length);
    const ready=Blob.prototype.arrayBuffer.call(blob);
    for(const part of run.parts){
      part.ready=ready;
      part.offset=part.relative-run.start;
    }
  }
`);
  s=change(s,'const {relative,blob,proof}=spans.get(key);','const {relative,ready,offset,proof}=spans.get(key);');
  s=change(s,'new Uint8Array(await Blob.prototype.arrayBuffer.call(blob))','new Uint8Array(await ready,offset,stride)');
  s=change(s,'{payload:key,stride,blob}','{payload:key,stride}');
  s=change(s,'return {keys, verified, hashMicros,','return {keys, verified, sourceRuns:runs.length, hashMicros,');
  const binding=`const kernels=new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob('${program.wasm}'),c=>c.charCodeAt(0)))).exports;\n`;
  return binding+s;
}
if(import.meta.main){
  const [work,dir]=process.argv.slice(2).map(x=>resolve(x));
  mkdirSync(work);
  mkdirSync(join(work,'pages'));
  symlinkSync(resolve('node_modules'),join(work,'node_modules'),'dir');
  const entry=join(work,'gather.mjs');
  // Resolve the original relative imports against the sealed source tree.
  const imports=lower().replaceAll("from './","from '"+resolve('src/prism')+"/");
  writeFileSync(entry,imports);
  const bind=join(work,'pages/bind-worker.mjs');
  writeFileSync(bind,change(read('pages/bind-worker.mjs'),'../src/prism/gather.mjs','../gather.mjs'));
  execFileSync(process.execPath,[bind],{cwd:dir,stdio:'inherit'});
}
