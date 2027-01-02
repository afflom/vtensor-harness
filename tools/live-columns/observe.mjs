// Keep the profile inside the test process. Persist only aggregate leaf
// counts and process-clock differences, never URLs, traces or user data.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {writeFileSync} from 'node:fs';
import {summarize} from './samples.mjs';

export async function observe(browser,page,dest){
  const session=await browser.newBrowserCDPSession();
  const profiles=[],boundaries=[],clocks=new Map();
  await page.exposeFunction('prismClock',async name=>{
    const {processInfo}=await session.send('SystemInfo.getProcessInfo');
    assert(!clocks.has(name));
    clocks.set(name,new Map(processInfo.map(({id,cpuTime})=>[id,cpuTime])));
  });
  session.on('Tracing.dataCollected',({value})=>{
    for(const {name,pid,id,ts,args} of value){
      if(name==='Profile'||name==='ProfileChunk'){
        if(!args.data)console.error('Empty profile packet',name,id,ts,Object.keys(args));
        profiles.push({name,pid,id,data:args.data});
      }
      if(name.startsWith('prism:'))boundaries.push({name,pid,ts});
    }
  });
  await session.send('Tracing.start',{categories:'-*,disabled-by-default-v8.cpu_profiler,blink.user_timing',
    options:'record-as-much-as-possible'});
  return async()=>{
    const done=once(session,'Tracing.tracingComplete');
    await session.send('Tracing.end');
    const [event]=await done;
    await session.detach();
    assert(!event.dataLossOccurred);
    const summary=summarize(boundaries,profiles,clocks);
    writeFileSync(dest+'.samples',JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
  };
}
