// Observe one release stream without adding a handshake on its critical path.
// The origin of the mounted clock is the same as the volume probe's timer.
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const probe=new URL('../probe-browser.mjs?stream',import.meta.url);
const path=join(process.argv[3],'clocks.json');
registerHooks({load(file,ctx,next){
  const result=next(file,ctx);
  if(file!==probe.href)return result;
  let source=Buffer.from(result.source).toString();
  function edit(key,patch){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>patch);
  }
  edit('const start = performance.now();\n            prepareChat(vector);',
    'const start = performance.now();const readyMs=start-before;\n            prepareChat(vector);');
  edit('const totalMs = performance.now() - start;',`const totalMs = performance.now() - start;
    const {routeMacs,transportColumns,transportWaitMicros,openedViews,operandPins,operandDrains,
      openedBytes,issuedBytes,joinedBytes,withdrawnBytes}=receipt.costs;
    console.log('physical-clocks '+JSON.stringify({readyMs,routeMacs,transportColumns,
      transportWaitMicros,openedViews,openedBytes,operandPins,operandDrains,
      issuedBytes,joinedBytes,withdrawnBytes}));`);
  edit("if (sample) await page.exposeFunction",`const pressure=await import('node:os');
    const host={load:pressure.loadavg(),free:pressure.freemem()};
    page.on('console',m=>{
      if(m.text().startsWith('physical-clocks '))capture(${JSON.stringify(path)},
        JSON.stringify({...JSON.parse(m.text().slice('physical-clocks '.length)),host})+'\\n',{flag:'wx'});
    });
    if (sample) await page.exposeFunction`);
  return {...result,source:"import {writeFileSync as capture} from 'node:fs';\n"+source};
}});
