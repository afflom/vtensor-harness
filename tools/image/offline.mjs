// Exercise the shipped launcher, without intercepting any browser route.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {launcher} from './encode.mjs';
import assert from 'node:assert/strict';

const [build,bundle,out]=process.argv.slice(2);
const entry=new URL('../package-source/chat.mjs?bundle',import.meta.url);
assert.equal(readFileSync(join(bundle,'start.py'),'utf8'),launcher());
const server=spawn('python3',['-u',join(bundle,'start.py'),'--no-browser'],{stdio:['ignore','pipe','inherit']});
try{
  const [url]=await once(createInterface({input:server.stdout}),'line');
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/);
  for(const file of ['model/prism.img','model/site/catalog.json','model/site/headers.bin']){
    const res=await fetch(new URL(file,url),{method:'HEAD'});
    assert.equal(res.status,404);
  }
  process.argv=[...process.argv.slice(0,2),build,resolve(bundle,'model'),out,url];
  await import(entry);
}finally{
  server.kill();
}
