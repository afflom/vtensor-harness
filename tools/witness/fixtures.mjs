// Reuse the published worker fixtures. Supply the actual runtime directory
// and gate the digest through its OTel stage instead of a JS input stream.
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]);
const bin=resolve(root,'.local/build/native/build/bin');
const script=process.argv[3];
assert(['check','cleanup','readers'].includes(script));
const hook=registerHooks({load(url,context,next){
  const result=next(url,context);
  const name=new URL(url).pathname;
  if(!/\/tools\/(cohort\/check|overlap\/(check|cleanup))\.mjs$/.test(name))return result;
  let source=Buffer.from(result.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,String(key));
    source=source.replace(key,()=>value);
  }
  edit("const config={args:[],cwd:join(dir,'worker')};",`const config={args:[],cwd:join(dir,'worker')};
  const {symlink}=await import('node:fs/promises');
  await symlink(${JSON.stringify(bin)},config.cwd,'dir');`);
  if(name.endsWith('/overlap/check.mjs')){
    edit(/fs\.createReadStream=\(path,[\s\S]*?(?=  syncBuiltinESMExports\(\);)/,'');
    edit(`const store=await handoff(config,[],0,{run:async(name,f)=>f({
    placement(){},continuation(){}
  })},{});`,`const store=await handoff(config,[],0,{run:async(name,f)=>{
    if(name==='prism.continuation.verify'){
      mark('hash-open');hashing.resolve();await verified.promise;
    }
    return f({placement(){},continuation(){}});
  }},{});`);
  }
  return {...result,source};
}});
try{await import('../overlap/'+script+'.mjs');}finally{hook.deregister();}
