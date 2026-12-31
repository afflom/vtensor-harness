// Specialize the two host imports at build time. Keep the released graph,
// exact numerical program and immutable worker verifier intact.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {identity} from '../../src/prism/intent.mjs';
import {dictionary} from '../../native/continuous/model.mjs';
import baseline from '../../prism/subwords/browser.json' with {type:'json'};

export async function lower(){
  const modules={};
  const compiled={};
  for(const [name,entry] of Object.entries({'startup':'pages/startup.mjs','weight-reader':'src/host/weight-reader.mjs'})){
    const result=await build({entryPoints:[entry],write:false,format:'esm',bundle:true,platform:'browser',
      plugins:[{name:'continuous',setup(plugin){
        if(name==='startup')plugin.onResolve({filter:/^\.\/extents\.mjs$/},args=>{
          assert.equal(args.importer,resolve('src/prism/qwen.mjs'));
          return {path:resolve('tools/continuous/browser.mjs')};
        });
        plugin.onLoad({filter:/\/host\/weight-reader\.mjs$/},({path})=>{
          assert.equal(path,resolve(entry));
          let contents=readFileSync(path,'utf8');
          for(const [match,substitute] of [
            ["import { addressedFrame, frame, viewAddress }",
             "import {bindings} from '../../tools/continuous/views.mjs';\nimport { addressedFrame, frame }"],
            ['const opened = new WeakSet();','const opened = new WeakSet();\n  const addresses=bindings();'],
            ['...movement, ...local,','...movement, ...addresses.metrics, ...local,'],
            ['const payload = tensor.leaf((offset - tensor.start) / stride);\n        return {payload,view:viewAddress(payload,name,offset,stride,role)};',
             'return addresses.resolve(tensor,name,offset,stride,role);']
          ]){
            assert.equal(contents.split(match).length,2);
            contents=contents.replace(match,()=>substitute);
          }
          return {contents,loader:'js'};
        });
      }}]});
    const text=result.outputFiles[0].text;
    assert(text.includes(name==='startup'?'Unbound operand dictionary':'viewDerivations'));
    compiled[name]=text;
    modules[name]=identity(text);
  }
  return {modules,compiled,dictionary:dictionary.key};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const path of ['overlay','.build/ui/apps/chat'])for(const [name,text] of Object.entries(compiled))
    writeFileSync(join(root,'examples/main',path,'src/lib/wllama',name+'.mjs'),text);
  writeFileSync(join(root,'equations.json'),JSON.stringify(baseline.equations));
  writeFileSync(join(root,'continuous.json'),JSON.stringify(record));
}
