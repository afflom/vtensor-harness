// Derive the physical reservation boundary from the authenticated browser
// application. The original reader owns every counter and the WASM lease.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {transform} from 'esbuild';
import {identity} from '../../src/prism/intent.mjs';
import {lower as parent} from '../activation/site.mjs';
import reference from '../../prism/activation/browser.json' with {type:'json'};

function replace(text,pattern,change){
  assert.equal(text.split(pattern).length,2,String(pattern));
  return text.replace(pattern,change);
}
export async function lower(){
  const {compiled,...binding}=await parent();
  assert.deepEqual(binding,reference.binding);
  let reader=compiled['weight-reader'];
  const original=readFileSync('src/prism/successors.mjs','utf8');
  const law=original.replace(/^import .*;$/gm,'').replace('export function successors','function successors');
  for(const key of ['var identity =','var requestOwner =','function conversations('])
    assert.equal(reader.split(key).length,2);
  const method=/    grant\(request, context\) \{[\s\S]*?\n    \},\n(?=    stats:)/;
  const [grant]=reader.match(method);
  let reserve=replace(grant,'    grant(request, context) {','  const submit = successors(weights,reserve,(job,measure)=>{');
  reserve=replace(reserve,'const grant = reserve(request, context, () => {','measure(() => {');
  reserve=replace(reserve,'current.clear();','const grant=job.admit();\n      current.clear();');
  reserve=replace(reserve,'\n    },\n','\n  });\n');
  reader=replace(reader,method,'    grant:submit,\n');
  reader=replace(reader,'  const reader = {',()=>reserve+'  const reader = {');
  reader=(await transform(reader+'\n'+law,{format:'esm',target:'esnext'})).code;
  compiled['weight-reader']=reader;
  return {compiled,modules:{...binding.modules,'weight-reader':identity(reader)},law:identity(original)};
}
export function route(text){
  text=replace(text,'const grant = await server.admit(body, op);',
    'const grant = await server.admit(body, op, req);');
  return replace(text,'body.max_tokens = grant.maxTokens;',
    'body.max_tokens = grant.maxTokens;\n\t\tif (grant.cachePrompt === false) body.cache_prompt = false;');
}
export function server(text){
  text="import {checkpointStages} from './checkpoint-stages.mjs';\n"+text;
  text=replace(text,'export class WllamaServer {',`export class WllamaServer {
  private readonly stages = checkpointStages(gguf,planPages,prepareWeights);`);
  text=replace(text,"const pages = await telemetry().run('vtensor.plan'",`const stages = this.stages(snapshot);
      const pages = await telemetry().run('vtensor.plan'`);
  text=replace(text,'await planPages(snapshot, gguf)','await stages.pages()');
  text=replace(text,'await prepareWeights(snapshot, gguf)','await stages.weights(op)');
  text=replace(text,'op.bytes(entry.cached!.size);','');
  text=replace(text,'wasmBytes, pages);',`wasmBytes, pages).catch(error=>{
        stages.discard();
        throw error;
      });`);
  text=replace(text,'async admit(request: Record<string, unknown>, parent?: unknown)',
    'async admit(request: Record<string, unknown>, parent: unknown, client: Request)');
  return replace(text,'return this.weights.grant(request, this.runtimeInfo.nCtx);',
    `return this.weights.grant(request, this.runtimeInfo.nCtx, {
      signal: client.signal,
      headers: Object.fromEntries(client.headers),
      scope: () => {
        if (this.weights !== reader) throw Error('Browser execution authority expired');
      }
    });`);
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const {compiled,...proof}=await lower();
  for(const path of ['overlay','.build/ui/apps/chat']){
    const here=join(root,'examples/main',path,'src/lib/wllama');
    writeFileSync(join(here,'checkpoint-stages.mjs'),readFileSync('src/prism/checkpoint-stages.mjs'));
    for(const [name,law] of [['routes.ts',route],['wllama-server.ts',server]]){
      const file=join(here,name),text=readFileSync(file,'utf8');
      writeFileSync(file,law(text));
    }
    for(const [name,text] of Object.entries(compiled))writeFileSync(join(here,name+'.mjs'),text);
  }
  writeFileSync(join(root,'successors.json'),JSON.stringify(proof));
}
