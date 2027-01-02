// Bind the emitted support to the existing proof and publication programs.
// A transfer owns the proof from issue, even before its reply is available.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {hash} from '../pins/lower.mjs';
import {bind,replace} from '../ready/lower.mjs';
import {proofOwner,lowerOwner} from '../../prism/obligations/proof-owner.mjs';
import release from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const base=new URL('../settle/lower.mjs?proof-owner',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==base.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const pass=await import(base).finally(()=>hook.deregister());
const plan=proofOwner();
export function transport(){
  let src=replace(pass.dispatch(),'promise,sibling});','promise,sibling,delegated:!!inflight});');
  src=replace(src,'if(transfer){','if(transfer){span.delegated=true;');
  return replace(src,'issued.delete(key);','span.delegated=job.delegated;issued.delete(key);');
}

export function lower(name,src){
  if(name==='lanes.mjs'){
    src=replace(src,'let remaining=count;','let remaining;');
    return replace(src,'if(--remaining<0)','remaining??=count();if(--remaining<0)');
  }
  if(name!=='gather.mjs')return src;
  const ready='const bytes=await ahead.consume(generation,key,spans.get(key),stride,team);';
  const batch='const verify=team.batch(keys.reduce((n,k)=>n+Number(!spans.get(k).proof),0));';
  const mapped='const reads = await Promise.allSettled(keys.map(async key => {';
  const body=src.split(mapped)[1].split('}));')[0];
  assert(body.includes(ready)&&body.indexOf('await ')===body.indexOf(ready)+ready.indexOf('await '));
  assert(body.includes('spans.get(key).verified??await verify(key,placed)'));
  // Every consume publishes its delegation synchronously. All map callbacks
  // have run to their first await before any local check can start.
  const predicate=lowerOwner(plan,'span.proof','span.delegated');
  src=replace(src,batch,'let open=0;const verify=team.batch(()=>open);function residual(span){'+predicate+'}');
  src=replace(src,ready,`const span=spans.get(key);
      const arrival=ahead.consume(generation,key,span,stride,team);
      const local=residual(span);
      if(local)open++;
      const bytes=await arrival;
      if(local===!!(proof||span.verified))throw Error('Unbound proof ownership');`);
  return src;
}
export function compile(rewrite,observe){
  return pass.parent.bundle('iife',{lower(name,text){
    const input=pass.lower(name,text),output=rewrite(name,input);
    observe?.(name,input,output);
    return output;
  },
    modules(b){b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transport(),loader:'js'}));}});
}
export const prelude=observe=>compile(lower,observe);
export const lanes=()=>lower('lanes.mjs',pass.laneProgram('lanes.mjs'));
export async function link(src,emit,relation){
  const prior=await pass.prelude(),next=await emit();
  const {proof,output}=bind(src,prior,next,release);
  const binding={relation,prior:hash(prior),next:hash(next),worker:proof,wasm:release.wasmSha256};
  return {binding,output};
}
export const build=src=>link(src,prelude,plan.key);
if(import.meta.main){
  const file=join(process.argv[2],'esm/index.js');
  const {binding,output}=await build(readFileSync(file,'utf8'));
  writeFileSync(file,output);
  console.log(JSON.stringify(binding,null,2));
}
