// Intentionally interrupt projection with an older committed private state
// still in the registry. Both failure delivery and revocation must happen.
import {mkdtemp,rm,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const {handoff}=await import(join(resolve(process.argv[2]),'src/native/handoff.mjs'));
const dir=await mkdtemp(join(tmpdir(),'prism-revoke-'));
try{
  const config={args:[],cwd:join(dir,'worker')};
  const store=await handoff(config,[],0,{run:(name,run)=>run({placement(){},continuation(){}})},{});
  const folder=config.args.at(-1);
  const barrier=Promise.withResolvers();
  const payload=Buffer.from('private continuation');
  const controller=new AbortController();
  let closing=false;
  const reply=value=>Object.assign([Buffer.from(JSON.stringify(value))],{statusCode:200});
  const host={signal:controller.signal,waitIdle:async()=>{},async send(path,body){
    if(path==='/slots?prism=extent'){
      if(closing){
        barrier.resolve();
        return new Promise((resolve,reject)=>controller.signal.addEventListener('abort',
          ()=>reject(controller.signal.reason),{once:true}));
      }
      return reply([{id:0,bytes:payload.length,cuts:[],tokens:[3,5]}]);
    }
    assert(path.endsWith('=save'));
    await writeFile(join(folder,body.filename),payload);
    return reply({n_saved:2,n_written:payload.length,branches:0,branch_bytes:0});
  }};
  await store.bind(host);
  const request=content=>({messages:[{role:'user',content}]});
  (await store.begin(request('first')))();
  await store.park();
  const retained=await readdir(folder);
  assert.equal(retained.length,2);
  closing=true;
  (await store.begin(request('other')))();
  await barrier.promise;
  controller.abort();
  await assert.rejects(store.close(false),{name:'AbortError'});
  const remaining=await readdir(folder);
  if(process.argv[3]==='control')assert.deepEqual(remaining,retained);
  else assert.deepEqual(remaining,[]);
  console.log(JSON.stringify({retained:retained.length,remaining:remaining.length}));
}finally{await rm(dir,{recursive:true,force:true});}
