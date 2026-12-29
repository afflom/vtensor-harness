// Isolated packaged worker with a private, short-lived slot store.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {modelKappa} from '../src/prism/admission.mjs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {createLaunch,runServer} from '../src/host/llama-server.mjs';
import {filenames} from './probe-browser.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {product} from '../src/prism/qwen.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
export async function withForkWorkers(probe){
  const signal=new AbortController().signal;
  const payload=readFileSync('.local/build/sea/host.uorc.gz');
  const trial={modelKappa,weights:product.root,runtime:kappa(gunzipSync(payload))};
  const runtime=await unpackRuntime(payload,trial.runtime);
  const sdk=createTelemetry();
  let store,sequence=0;
  async function worker(test,batch,{storage=true}={}){
    const launch=createLaunch({runtime,model:filenames[0],alias:product.id,socket:'fork-'+(++sequence)+'.sock'});
    if(batch!==undefined)launch.args.push('--batch-size',String(batch));
    if(storage)launch.args.push('--slot-save-path',store+'/');
    await runServer(launch,{signal,sdk,async onReady(backend){
      const {send,waitIdle,workingSet}=backend;
      async function call(route,body){
        const res=await send(route,body,signal);
        const parts=[];
        for await(const chunk of res)parts.push(chunk);
        const value=JSON.parse(Buffer.concat(parts));
        assert.equal(res.statusCode,200,JSON.stringify(value.error));
        await waitIdle();
        return value;
      }
      const [slot]=await call('/slots',null);
      const state=(action,filename='branch.bin')=>call('/slots/'+slot.id+'?action='+action,{filename});
      await test({call,state,id_slot:slot.id,workingSet,backend,sdk});
    }});
  }
  try{
    store=mkdtempSync(join(tmpdir(),'prism-branches-'));
    await probe(worker,trial);
    console.log(JSON.stringify(trial,null,2));
  }finally{
    try{await sdk.shutdown();}finally{
      rmSync(runtime,{recursive:true,force:true});
      if(store)rmSync(store,{recursive:true,force:true});
    }
  }
}
