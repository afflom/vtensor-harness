// Compare actual packaged predictions with the ordered coefficient profile
// on identical input prefixes. A different argmax remains visible evidence.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {filenames} from './probe-browser.mjs';
import {product} from '../src/prism/qwen.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {createLaunch,runServer} from '../src/host/llama-server.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';
import comparison from '../prism/trunk-comparison.json' with {type:'json'};
import {identity} from '../src/prism/intent.mjs';

const path=resolve('.local',product.id);
const report=JSON.parse(execFileSync(path,['--verify'],{encoding:'utf8',stdio:['ignore','pipe','inherit']}));
assert.equal(report.modelKappa,modelKappa);
assert.equal(report.weights,product.root);
const runtime=await unpackRuntime(readFileSync('.local/build/sea/host.uorc.gz'),report.runtime);
const sdk=createTelemetry(),prefix=[],rows=[];
try{
  await runServer(createLaunch({runtime,model:filenames[0],alias:product.id}),{
    sdk,signal:new AbortController().signal,
    onReady:async({send,signal,waitIdle})=>{
      for(const {input,token} of comparison.steps){
        prefix.push(input);
        const reply=await send('/completion',{prompt:prefix,temperature:0,n_predict:1,
          n_probs:1,cache_prompt:false},signal);
        assert.equal(reply.statusCode,200);
        const data=[];
        for await(const block of reply)data.push(block);
        await waitIdle();
        const result=JSON.parse(Buffer.concat(data));
        assert.equal(result.completion_probabilities.length,1);
        const [{id,logprob}]=result.completion_probabilities;
        assert.ok(Number.isSafeInteger(id)&&Number.isFinite(logprob));
        rows.push({input,coefficient:token,native:id,logprob,agree:id===token});
      }
    }
  });
  assert.equal(rows.length,comparison.steps.length);
  const executableSha256=createHash('sha256').update(readFileSync(path)).digest('hex');
  console.log(JSON.stringify({modelKappa,weights:product.root,executableSha256,
    comparison:identity(comparison),rows},null,2));
}finally{
  await sdk.shutdown();
  await rm(runtime,{recursive:true});
}
