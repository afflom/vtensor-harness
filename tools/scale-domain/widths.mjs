// Price the complete linked matrices at the same consumer widths as the
// reference sweep, including the transition into another physical strip.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {replace} from '../ready/lower.mjs';

const target=new URL('../coefficient-grant/rows.mjs?incidence',import.meta.url);
const bindings=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==target.href)return r;
  const s=Buffer.from(r.source).toString();
  const driver=s.slice(s.indexOf('const [work,folder]='));
  return {...r,source:replace(s,driver,'export {provider,shapes};')};
}});
const {provider,shapes}=await import(target.href).finally(()=>bindings.deregister());
const [work,folder]=process.argv.slice(2);
const modules=['control','candidate'].map(arm=>provider(join(work,arm,'esm/wasm/wllama.wasm')));
const prior=JSON.parse(readFileSync(join(work,'results/rows.json')));
assert.deepEqual(modules.map(({module,stats})=>({module,stats})),prior.modules);
const records=[];
for await(const shape of shapes(join(work,'control'),folder)){
  const {width,rows,bytes,leaf,suffix}=shape;
  const {times,widths,digest,...key}=prior.records[records.length];
  assert.deepEqual({width,rows,bytes,leaf,suffix},key);
  const calls=modules.map(m=>m.bind(shape));
  const groups=[];
  for(const columns of widths.keys()){
    const clocks=[[],[]];
    let result;
    for(const i of [0,1,1,0]){
      const sample=calls[i](columns+1);
      result??=sample.digest;
      assert.equal(sample.digest,result);
      clocks[i].push(sample.ms);
    }
    if(!columns)assert.equal(result,digest);
    groups.push({digest:result,clocks});
  }
  records.push({leaf,groups});
}
assert.equal(records.length,prior.records.length);
console.log(JSON.stringify({modules:prior.modules.map(p=>p.module),records}));
