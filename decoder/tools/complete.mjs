// Local comparison entry point. The prompt is raw UTF-8. No chat template,
// prompt IDs, saved state, reference output or model code is loaded.
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createTelemetry} from '../src/telemetry.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {dialogue,prompts} from '../src/prism/dialogue.mjs';
import {openTextProvider} from '../src/prism/text-provider.mjs';
import {openOperands} from './import-trunk.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import dictionary from '../prism/lexicon.json' with {type:'json'};
import {runtime} from '../src/prism/decoder-admission.mjs';

const load=p=>readFileSync(new URL('../'+p,import.meta.url));

export async function openCompletion(telemetry,signal){
  assert.equal(kappa(load('src/prism/gguf.mjs')),dictionary.reader);
  assert.equal(identity(await decoderRuntime(fileURLToPath(new URL('../',import.meta.url)))),runtime);
  const module=load('dist/compiled-graph.wasm'),activation=load('dist/planes.wasm');
  const capacity=process.availableMemory();
  const files=await openOperands(capacity,signal);
  return openTextProvider({files,module,activation,capacity,telemetry});
}

export const line=(_,bytes)=>bytes.includes('\n'.charCodeAt(0));
if(import.meta.main){
  const args=process.argv.slice(2);
  const session=args.includes('--session');
  if(new Set(args).size!==args.length||args.some(a=>a!=='--session'&&a!=='--line'))
    throw Error('Usage: node tools/complete.mjs [--session] [--line]');
  const text=session?undefined:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(readFileSync(0));
  if(!session&&!text)throw Error('Expected nonempty UTF-8 input');
  const lifetime=new AbortController(),{signal}=lifetime;
  const telemetry=createTelemetry({historySize:0});
  function cancel(){
    lifetime.abort();
    if(session)process.stdin.destroy();
  }
  process.once('SIGINT',cancel);
  let model;
  try{
    model=await openCompletion(telemetry,signal);
    const stop=args.includes('--line')?line:()=>false;
    const stream=session?dialogue(model,prompts(process.stdin),{signal,stop}):model.generate(text,{signal,stop});
    for await(const step of stream){
      const chunk=session?JSON.stringify(step)+'\n':step.text;
      if(chunk&&!process.stdout.write(chunk))await once(process.stdout,'drain',{signal});
      await new Promise(resolve=>setImmediate(resolve));
    }
  }finally{
    process.off('SIGINT',cancel);
    model?.close();
    await telemetry.shutdown();
  }
}
