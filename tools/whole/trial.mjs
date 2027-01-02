// Both storage contracts run through the same built application and chooser.
// Only the Node test runner knows about the separate transfer-time audit.
import {registerHooks} from 'node:module';
import {join,resolve} from 'node:path';
import {writeFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {verify} from '../shell/compile.mjs';
import {snapshot,stalls} from '../residual/pressure.mjs';
import {read} from '../headers/verify.mjs';
import assert from 'node:assert/strict';

const [dir,folder,kind,out]=process.argv.slice(2);
assert(['image','whole'].includes(kind));
const site=resolve(dir,'site');
const app=verify(site);
assert.deepEqual(app,read(join(dir,'results'),'compiled'));
const url=new URL('../package-source/chat.mjs?whole',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=replace(Buffer.from(r.source).toString(),"join(build,'examples/main/dist')",JSON.stringify(site));
  if(kind==='whole')s=replace(s,"JSON.parse(readFileSync(join(dir,'certificate.json')))",
    JSON.stringify(read(join(dir,'results'),'verified')));
  s=replace(s,"const matched=await Promise.race",String.raw`const appeared=row.filter({hasText:/\S/}).first().waitFor({state:'visible',timeout:0})
    .then(()=>performance.now()-submitted);
  const matched=await Promise.race`);
  s=replace(s,'appMs:selected-opened,','rowMs:await appeared,appMs:selected-opened,');
  s=replace(s,"writeFileSync(out,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});","exported=result;");
  return {...r,source:'export let exported;\n'+s};
}});
process.argv=[...process.argv.slice(0,2),join(dir,'control'),folder,out];
const before=snapshot(),start=performance.now();
const {exported:chat}=await import(url).finally(()=>hook.deregister());
const result={kind,address:app.address,before,after:snapshot(),wallMs:performance.now()-start,chat};
stalls(result);
writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
