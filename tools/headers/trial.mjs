// Serve the complete built app and use the unchanged release folder picker.
// Only clock observation and the server's static root differ from chat.mjs.
import {registerHooks} from 'node:module';
import {resolve,join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {verify} from '../shell/compile.mjs';
import {snapshot,stalls} from '../residual/pressure.mjs';
import {replace} from '../ready/lower.mjs';
import {inspect} from '../package-source/verify.mjs';
const [dir,folder,arm,out]=process.argv.slice(2);
assert(['control','candidate'].includes(arm));
const site=resolve(dir,arm==='control'?'published':'target');
const {address}=verify(site);
const url=new URL('../package-source/chat.mjs?headers',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=replace(Buffer.from(r.source).toString(),"join(build,'examples/main/dist')",JSON.stringify(site));
  s=replace(s,"const page=await context.newPage();",
    "const page=await context.newPage();page.on('response',r=>{if(r.status()>=400)errors.push(String(r.status())+new URL(r.url()).pathname);});");
  s=replace(s,"const matched=await Promise.race",`const appeared=row.filter({hasText:/\\S/}).first().waitFor({state:'visible',timeout:0})
    .then(()=>performance.now()-submitted);
  const matched=await Promise.race`);
  s=replace(s,'appMs:selected-opened,','rowMs:await appeared,appMs:selected-opened,');
  s=replace(s,"writeFileSync(out,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});",
    "exported=result;");
  return {...r,source:'export let exported;\n'+s};
}});
process.argv=[...process.argv.slice(0,2),join(dir,arm),folder,out];
const before=snapshot(),start=performance.now();
const {exported:chat}=await import(url).finally(()=>hook.deregister());
inspect(chat);
const result={arm,address,before,after:snapshot(),wallMs:performance.now()-start,chat};
stalls(result);
writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
