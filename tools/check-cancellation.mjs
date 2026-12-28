// Integration fixture for an isolated runServer instance. Never address the public queue.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { product } from '../src/prism/qwen.mjs';
import { target } from '../src/native/api.mjs';

export async function checkCancellation({send, signal, waitIdle}) {
  async function slot() {
    const response = await send('/slots', null, signal);
    assert.equal(response.statusCode, 200);
    const chunks = [];
    for await (const data of response) chunks.push(data);
    const slots = JSON.parse(Buffer.concat(chunks));
    assert.equal(slots.length, 1);
    return slots[0];
  }
  // Test workload and watchdog only. No inference limits are set by this fixture.
  const task = {
    model:product.id, stream:true, return_progress:true,
    messages:[{role:'system',content:' ABC'.repeat(4096)},{role:'user',content:'ok'}],
  };
  const results = [];
  for (const trial of ['first','reacquired']) {
    const stop = new AbortController();
    const request = AbortSignal.any([stop.signal,signal]);
    const response = await send(target.routes.chat,task,request);
    assert.equal(response.statusCode,200);
    try {
      await once(response,'data',{signal:request});
      await wait(1100,undefined,{signal});
      const active = await slot();
      assert.equal(active.is_processing,true);
      assert.equal(active.n_prompt_tokens_processed,0);
      assert.ok(active.n_prompt_tokens > 1);
      response.on('error',error=>{
        assert.ok(stop.signal.aborted && ['ABORT_ERR','ECONNRESET'].includes(error.code),error.message);
      });
      const start = performance.now();
      stop.abort();
      // Exercise the production reclamation path itself. Sampling slots
      // until one looks idle can mask a lost release in the controller.
      const watchdog = new AbortController();
      try {
        await Promise.race([waitIdle(),wait(30000,undefined,{signal:watchdog.signal}).then(()=>{
          throw Error('Cancelled graph still held');
        })]);
      } finally { watchdog.abort(); }
      assert.equal((await slot()).is_processing,false);
      results.push({trial,batch:active.n_prompt_tokens,releasedMs:performance.now()-start});
    } finally {
      stop.abort();
    }
  }
  return results;
}
