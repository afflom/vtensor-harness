// Replay both admitted transformations without changing their historical
// inputs. Every lifted consumer must own exactly one occurrence of the
// original dependency. Reversing the lift must reproduce the other pass.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {read} from '../headers/verify.mjs';
import {lower as released} from '../settle/site.mjs';
import {application} from '../cover/site.mjs';
import {compile as project,build as bind} from '../volume-grant/site.mjs';
import loan from '../../prism/column-loan/owner.json' with {type:'json'};
import grant from '../../prism/volume-grant/owner.json' with {type:'json'};

const url=new URL('../cover/site.mjs?activation-join',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  const source=replace(Buffer.from(r.source).toString(),
    'function edit(name,before,after){','const edits=[]; function edit(name,before,after){edits.push({name,before,after});');
  return {...r,source:replace(source,'return {compiled:modules,binding};','return {compiled:modules,binding,edits};')};
}});
const {lower}=await import(url).finally(()=>hook.deregister());

export function compose(sources,edits){
  const result={...sources},positions=[];
  for(const {name,before,after} of edits){
    assert(before&&after&&before!==after);
    const source=sources[name];
    const start=source.indexOf(before);
    assert(start>=0&&source.lastIndexOf(before)===start,'Unresolved producer');
    const end=start+before.length;
    assert(positions.every(p=>p.name!==name||p.end<=start||p.start>=end),'Overlapping transformations');
    positions.push({name,start,end,output:identity(after)});
  }
  // All coordinates refer to the immutable predecessor, even when one
  // replacement would introduce a new occurrence of a later expression.
  const order=positions.map((p,i)=>({...p,...edits[i]})).sort((a,b)=>b.start-a.start);
  for(const {name,start,end,after} of order)
    result[name]=result[name].slice(0,start)+after+result[name].slice(end);
  const replay={...result};
  for(const {name,start,before,after} of order.toReversed()){
    assert.equal(replay[name].slice(start,start+after.length),after);
    replay[name]=replay[name].slice(0,start)+before+replay[name].slice(start+after.length);
  }
  assert.deepEqual(replay,sources);
  return {compiled:result,positions};
}

export async function compile(){
  const original=(await released()).compiled;
  const proof=lower(original,read('prism/cover','layout'),read('prism/cover','cover'));
  assert.deepEqual(proof.binding,read('prism/cover','binding'));
  assert.deepEqual(compose(original,proof.edits).compiled,proof.compiled);
  const {compiled:coordinates,binding,telemetry}=await project();
  assert.deepEqual({worker:grant.worker,...binding},grant);
  const {compiled,positions}=compose(coordinates,proof.edits);
  const modules=Object.fromEntries(Object.entries(compiled).map(([k,v])=>[k,identity(v)]));
  const {coverBytes,fixedProof}=proof.binding;
  return {compiled,positions,telemetry,binding:{...grant,modules,coverBytes,fixedProof,
    wasm:loan.wasm,relation:identity(positions)}};
}
export async function build(module){
  const {output,binding}=await bind(module);
  assert.deepEqual(binding,grant);
  return {...await compile(),output};
}
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
if(import.meta.main){
  const work=process.argv[2],root=join(work,'candidate');
  const file=p=>join(root,p);
  const {compiled,binding,output}=await build(readFileSync(join(work,'control/esm/index.js'),'utf8'));
  assert.equal(output,readFileSync(file('esm/index.js'),'utf8'));
  assert.deepEqual(read(join(work,'results'),'owner'),grant);
  const app='examples/main/.build/ui/apps/chat/src/lib/wllama/';
  for(const target of ['examples/main/overlay/src/lib/wllama/',app]){
    for(const [name,text] of Object.entries(compiled)){
      const path=file(target+name+'.mjs');
      assert.equal(identity(readFileSync(path,'utf8')),grant.modules[name]);
      if(binding.modules[name]!==grant.modules[name])writeFileSync(path,text);
    }
  }
  const server=file(app+'wllama-server.ts');
  writeFileSync(server,application(readFileSync(server,'utf8')));
  const image='esm/wasm/wllama.wasm',binary=join(work,'numeric/candidate',image);
  assert.equal(sha(file(image)),loan.base);
  assert.equal(sha(binary),binding.wasm);
  copyFileSync(binary,file(image));
  assert.equal(sha(file(image)),binding.wasm);
  const {worker,...plan}=binding;
  for(const [path,value] of [['pins',{proof:worker,binding:plan}],['../results/owner',binding],['../results/binding',binding]])
    writeFileSync(file(path+'.json'),JSON.stringify(value)+'\n');
}
