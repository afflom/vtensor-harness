import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {target} from '../src/native/api.mjs';
import {capacity} from '../src/host/capacity.mjs';
import {writeRecord} from './qualify-flows.mjs';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
const system=(...args)=>execFileSync('systemctl',['--user',...args],{encoding:'utf8'}).trim();
const sampleMs=1000; // observation cadence only, never a computation deadline

export function priorPages(root,pages,log){
  const original=read(resolve(root,'prism/protocol-checks.json'));
  const control=original.toolRoundTrip;
  const {modelKappa,facets}=read(resolve(root,'prism/harness-model.json'));
  const {name,distribution}=facets.desiredState.identity;
  assert.equal(control.modelKappa,modelKappa);
  const previous=read(pages);
  assert.equal(previous.release,read(resolve(root,'package.json')).version);
  const rows=readFileSync(log,'utf8').split('\n').filter(line=>line.startsWith('{')).map(line=>JSON.parse(line));
  const [download,...turns]=rows;
  assert.equal(download.release,previous.release);
  assert(download.downloadAndStartMs>0&&previous.readyMs>0&&turns.length>0);
  assert.deepEqual(turns,previous.turns);
  const driver=kappa(readFileSync(resolve(root,'tools/check-chat.mjs')));
  assert.equal(driver,kappa(readFileSync('tools/check-chat.mjs')));
  return {control,pagesControl:{origin:original.pagesControl.origin,modelKappa,weights:control.weights,
    driver,...previous,buildURL:new URL('v'+previous.release+'/'+name,distribution).href,
    downloadAndStartMs:download.downloadAndStartMs}};
}

// Peak cgroup charges already include anonymous memory. Keep completed
// measurements as a useful target, never as a minimum admission size.
export function listenerGrant(host,workers,concurrent){
  const count=concurrent.peak;
  const fixed=Math.max(...workers.map(w=>w.fixed));
  const minimum=Math.max(...workers.map(w=>w.minimum));
  const bytes=Math.min(host.bytes,Math.max(concurrent.observed.peakChargedBytes,
    ...workers.map(w=>w.quote)));
  for(const value of [count,fixed,minimum,bytes,host.threads])
    assert(Number.isSafeInteger(value)&&value>=0);
  assert(count>0&&minimum>0);
  const graph=Math.floor(bytes/count)-fixed;
  if(host.threads<count||graph<minimum)return;
  return {bytes,graph};
}

export async function withListener(binary,baseline,modelKappa,run){
  const workers=read(resolve(baseline,'prism/worker-pair.json')).map(r=>r.trial.memory);
  workers.push(read(resolve(baseline,'prism/prefill.json')).original.memory);
  const concurrent=read(resolve(baseline,'prism/concurrent.json'));
  let grant;
  while(!(grant=listenerGrant(capacity(),workers,concurrent)))await wait(sampleMs);
  const server=createServer();
  server.listen(0,target.host);
  await once(server,'listening');
  const {port}=server.address();
  await new Promise(done=>server.close(done));
  const unit='prism-qualification-'+randomUUID()+'.service';
  const origin='http://'+target.host+':'+port;
  execFileSync('systemd-run',['--user','--collect','--unit='+unit,
    '-p','MemoryMax='+grant.bytes,'-p','MemorySwapMax=0','-p','CPUWeight=idle',
    '--setenv=PRISM_GRAPH_BYTES='+grant.graph,resolve(binary),'--port',String(port)],{stdio:'inherit'});
  try{
    for(;;){
      assert.equal(system('is-active',unit),'active');
      let response;
      try{response=await fetch(origin+target.routes.health);}
      catch(error){
        if(error.cause?.code!=='ECONNREFUSED')throw error;
        await wait(sampleMs);
        continue;
      }
      assert(response.ok);
      const health=await response.json();
      assert.equal(health.modelKappa,modelKappa);
      assert(!health.busy&&!health.queued);
      break;
    }
    return await run({unit,origin,port,interval:sampleMs/1000,grant});
  }finally{
    if(system('show','-p','LoadState','--value',unit)==='loaded')system('stop',unit);
  }
}

export async function measureListener({baseline,pages,log,binary,modelKappa,json}){
  const {control,pagesControl}=priorPages(baseline,pages,log);
  assert.notEqual(control.modelKappa,modelKappa);
  await withListener(binary,baseline,modelKappa,async ({origin,unit,port,interval,grant})=>{
    const candidate=await json([process.execPath,'tools/check-responses.mjs',origin]);
    const stream=await json([process.execPath,'tools/check-stream-sharing.mjs',origin]);
    const concurrent=await json(['python3','-B','tools/observe-service.py',String(interval),unit,String(port),'--concurrent']);
    for(const result of [candidate,stream,concurrent])assert.equal(result.modelKappa,modelKappa);
    assert.equal(candidate.weights,control.weights);
    const protocol=read('prism/protocol-checks.json');
    writeRecord('prism/tool-sharing.json',{control,candidate});
    writeRecord('prism/protocol-checks.json',{...protocol,toolRoundTrip:candidate,pagesControl});
    writeRecord('prism/stream-sharing.json',stream);
    writeRecord('prism/concurrent.json',{...concurrent,grant});
  });
}
