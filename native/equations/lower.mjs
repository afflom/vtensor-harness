// Source boundary of the two existing vTensor adapters. Retain ABI guards,
// borrowed views and the independently qualified primitive implementations.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {compile} from './compiler.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sources={
  linux:'b26e1ebfa5df4c4cee1ba3be0842aa6c516caf1d23dd32be9970a394227a71ed',
  browser:'d5e3ffecdf0ceaeba16af83cbf41c445626a325cef2ae5e326a5e5067485177f'
};
export function lower(src,host){
  assert(Object.hasOwn(sources,host));
  const read=file=>readFileSync(join(src,file),'utf8');
  let rust=read('ops.rs');
  assert.equal(sha(rust),sources[host],host+' input');
  const primitives=Object.fromEntries(['radix.rs','exponential.rs'].map(file=>{
    const bytes=read(file);
    assert.equal(bytes,readFileSync(new URL('../../prism/products/'+file,import.meta.url),'utf8'));
    return [file,sha(bytes)];
  }));
  const {bodies,contract}=compile();
  const start={rms:'let mut sum = 0.0f64;',hyper:'let mut sum = 0.0;',delta:'for (g, &x) in factors.iter_mut()'};
  for(const [name,body] of Object.entries(bodies)){
    const fn=rust.indexOf('pub fn '+name+'(');
    const from=rust.indexOf(start[name],fn),to=rust.indexOf('\n}',fn);
    assert(fn>=0 && from>fn && to>from);
    rust=rust.slice(0,from)+body+rust.slice(to);
  }
  return {rust,contract:{...contract,primitives},adapter:{host,input:sources[host],output:sha(rust)}};
}
if(import.meta.main){
  const [src,path,host]=process.argv.slice(2);
  const {rust,...proof}=lower(src,host);
  writeFileSync(join(src,'ops.rs'),rust);
  writeFileSync(path,JSON.stringify(proof,null,2)+'\n');
}
