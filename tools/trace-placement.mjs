// Instrument the same request at delivery without recording streamed text.
// A stalled or interrupted experiment must remain distinguishable from a
// settled lease. This driver is separate from the cold timing comparison.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import assert from 'node:assert/strict';

export function observations(log) {
  const matches=log.matchAll(/^(\S+) qtest frame (\S+) (\S+) (\d+) (\d+) (\d+)$/gm);
  let first;
  const samples=[];
  for(const [,ts,finish,added,before,read,plan] of matches) {
    const time=Date.parse(ts);
    first??=time;
    const length=Number(before)+(added==='undefined'?0:Number(added));
    const previous=samples.at(-1);
    assert.equal(Number(before),previous?.length??0);
    assert.ok(!previous || (time-first>=previous.ms && Number(read)>=previous.bytes &&
      Number(plan)>=previous.planMicros));
    samples.push({ms:time-first,length,bytes:Number(read),planMicros:Number(plan),
      finish:['null','undefined'].includes(finish)?null:finish});
  }
  assert.ok(samples.length>0);
  return samples;
}

export function trace(log,request,build,result) {
  const samples=observations(log);
  const application=kappa(readFileSync(join(build,'esm/index.js')));
  const out={request,application,samples};
  if (result) {
    const {text,receipt,firstMs,totalMs}=result;
    assert.equal(receipt.outcome,'ok');
    assert.equal(samples.at(-1).length,text.length);
    assert.equal(receipt.costs.unconfirmed,0);
    out.settlement={kappa:receipt.kappa,firstMs,totalMs,usage:receipt.usage,text};
  }
  return out;
}

if (import.meta.main) {
  const [tree,path,log,output]=process.argv.slice(2);
  const build=resolve(tree);
  const vector=JSON.parse(readFileSync(path));
  if (log) {
    const raw=output && readFileSync(output,'utf8');
    console.log(JSON.stringify(trace(readFileSync(log,'utf8'),vector,build,raw?JSON.parse(raw):null),null,2));
    process.exit(0);
  }
  const dir=mkdtempSync(resolve('.placement-probe-'));
  try {
    const target=join(dir,'probe.mjs');
    const source=readFileSync('tools/probe-browser.mjs','utf8');
    const match='const content = frame.choices[0]?.delta?.content;';
    assert.equal(source.split(match).length,2);
    writeFileSync(target,source.replace(match,match+
      "\n              console.log('qtest frame',frame.choices[0]?.finish_reason,content?.length,text.length,reader.stats().localBytes,reader.stats().poolPlanMicros);"));
    const {probeBrowser}=await import(pathToFileURL(target));
    const {output}=await probeBrowser({build,artifact:readFileSync(join(build,'esm/wasm/wllama.wasm')),
      vector,sample:()=>{}});
    console.log(JSON.stringify(output));
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
