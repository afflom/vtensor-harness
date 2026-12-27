// Isolated acceptance test. Only the process created here is stopped.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {product} from '../src/prism/qwen.mjs';
import {target} from '../src/native/api.mjs';
import {modelKappa} from '../src/prism/admission.mjs';

const path=resolve(process.argv[2]);
const probe=createServer();
probe.listen(0,target.host);
await once(probe,'listening');
const port=String(probe.address().port);
await new Promise(done=>probe.close(done));
const api=spawn(path,['--port',port],{stdio:['ignore','ignore','pipe']});
const exited=once(api,'exit');
const task={system:'Return one JSON object.',task:'Set the key "n" to the value of 2 + 3.',
  response_format:{type:'json_object'}};
try {
  await new Promise((ready,reject)=>{
    createInterface({input:api.stderr}).on('line',line=>{
      console.error(line);
      if(line.endsWith(' ready at http://'+target.host+':'+port+'/v1'))ready();
    });
    exited.then(()=>reject(Error('API startup failed')),reject);
  });
  const runner=spawn(process.execPath,['tools/agent.mjs','--pipeline','--port',port],{stdio:['pipe','pipe','inherit']});
  const finished=once(runner,'exit');
  const runs=[];
  const start=performance.now();
  for(const id of ['first','again'])runner.stdin.write(JSON.stringify({...task,id})+'\n');
  runner.stdin.end();
  for await(const line of createInterface({input:runner.stdout})){
    const item=JSON.parse(line);
    runs.push({...item,elapsedMs:performance.now()-start});
    console.error(item.id,item.content,item.fulfillment.state);
  }
  assert.equal((await finished)[0],0);
  assert.equal(runs.length,2);
  const [a,b]=runs;
  assert.equal(a.modelKappa,modelKappa);
  assert.deepEqual(JSON.parse(a.content),{n:5});
  assert.equal(a.fulfillment.state,'Settled');
  assert.equal(a.reused,false);
  assert.equal(b.reused,true);
  assert.equal(b.receiptKappa,a.receiptKappa);
  assert.deepEqual(b.work,{prefill:0,generated:0});
  console.log(JSON.stringify({modelKappa,weights:product.root,task,runs,
    executableSha256:createHash('sha256').update(readFileSync(path)).digest('hex')},null,2));
} finally {
  api.kill('SIGTERM');
  await exited;
}
