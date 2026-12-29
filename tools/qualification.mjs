// Dependency evaluation for release witnesses. A receipt is reusable only
// when the producer, all inputs, upstream outcomes and produced bytes match.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream,existsSync,readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {build} from 'esbuild';
import {canonicalJson} from '../node_modules/prism-code/src/archive.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {writeRecord} from './qualify-flows.mjs';

const identity=x=>kappa(Buffer.from(canonicalJson(x)));
export async function digest(file){
  const hash=createHash('sha256');
  for await(const data of createReadStream(file))hash.update(data);
  return hash.digest('hex');
}
async function inventory(paths){
  const result={};
  for(const path of paths)result[path]=await digest(path);
  return result;
}
// Trace static imports without executing producers. Dynamic browser modules
// and assets loaded by path must be declared by their owning provider.
export async function sourceInputs(files){
  const entryPoints=files.filter(name=>name.endsWith('.mjs'));
  if(!entryPoints.length)return files;
  const {metafile}=await build({entryPoints,bundle:true,platform:'node',format:'esm',
    write:false,metafile:true,outdir:'.local/qualification/analysis',packages:'external',
    plugins:[{name:'runtime-assets',setup(ctx){
      ctx.onResolve({filter:/.*/},args=>args.kind==='dynamic-import'?{external:true}:undefined);
    }}]});
  return [...new Set([...files,...Object.keys(metafile.inputs),'package-lock.json'])].sort();
}

export function order(rules){
  const active=new Set(),done=new Set(),owners=new Set();
  function visit(id){
    assert(Object.hasOwn(rules,id),'Missing producer '+id);
    if(done.has(id))return;
    assert(!active.has(id),'Cyclic dependency '+id);
    assert.match(id,/^[a-z0-9-]+$/);
    active.add(id);
    const {requires=[],outputs=[]}=rules[id];
    for(const dep of requires)visit(dep);
    for(const path of outputs){
      assert(!owners.has(path),'Conflicting producers for '+path);
      owners.add(path);
    }
    active.delete(id);
    done.add(id);
  }
  for(const id of Object.keys(rules))visit(id);
  return [...done];
}
export async function qualify(rules,{dir,provider,observe=()=>{}}){
  const ids=order(rules),outcomes=new Map();
  await mkdir(dir,{recursive:true});
  for(const id of ids){
    const {outputs=[],requires=[],run,validate,parameters=null}=rules[id];
    const inputs=await sourceInputs(rules[id].inputs??[]);
    const path=join(dir,id+'.json');
    const dependencies=requires.map(name=>[name,outcomes.get(name)]);
    const address=async()=>identity({id,provider,dependencies,parameters,
      inputs:await inventory(inputs),outputs,producer:run.toString()});
    const key=await address();
    const old=existsSync(path)&&JSON.parse(readFileSync(path));
    let receipt;
    if(outputs.length&&old?.key===key&&outputs.every(file=>existsSync(file))){
      const current=await inventory(outputs);
      if(identity(current)===identity(old.files))receipt={key,files:current};
    }
    if(receipt){
      await validate?.();
      observe(id,'reused');
    }else{
      observe(id,'running');
      await run();
      await validate?.();
      assert.equal(await address(),key,'Inputs changed while running '+id);
      receipt={key,files:await inventory(outputs)};
      if(outputs.length)writeRecord(path,receipt);
      observe(id,'verified');
    }
    outcomes.set(id,identity(receipt));
  }
  return outcomes;
}
