import {build} from 'esbuild';
import {resolve,join} from 'node:path';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {lower as previous} from '../continuous/site.mjs';
import {identity} from '../../src/prism/intent.mjs';
import parent from '../../prism/continuous/browser.json' with {type:'json'};

const compile=async(entry,options={})=>(await build({
  entryPoints:[entry],bundle:true,platform:'browser',write:false,...options
})).outputFiles[0].text;
export async function lower(){
  const old=await previous();
  const {compiled,...prior}=old;
  assert.deepEqual(prior,parent.binding);
  const worker=await compile('tools/activation/worker.mjs',{format:'iife',minify:true});
  const startup=await compile('pages/startup.mjs',{format:'esm',plugins:[{
    name:'activation',
    setup(plugin){
      plugin.onResolve({filter:/^\.\/extents\.mjs$/},args=>{
        assert.equal(args.importer,resolve('src/prism/qwen.mjs'));
        return {path:resolve('tools/activation/browser.mjs')};
      });
      plugin.onResolve({filter:/^prism:extent-verifier$/},()=>({namespace:'prism',path:'extent-verifier'}));
      plugin.onLoad({filter:/^extent-verifier$/,namespace:'prism'},()=>({contents:worker,loader:'text'}));
    }
  }]});
  assert(startup.includes('Incompatible verification demand')&&startup.includes('Verification worker failed'));
  const modules={...prior.modules,startup:identity(startup)};
  return {compiled:{...compiled,startup},modules,dictionary:prior.dictionary,verifier:identity(worker)};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const path of ['overlay','.build/ui/apps/chat'])for(const [name,text] of Object.entries(compiled))
    writeFileSync(join(root,'examples/main',path,'src/lib/wllama',name+'.mjs'),text);
  writeFileSync(join(root,'activation.json'),JSON.stringify(record));
}
