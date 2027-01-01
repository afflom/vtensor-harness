// Run in a fresh build process. Compile both the unobserved image and
// a separately addressed clock image through the identical specialization.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {clocks} from './clock.mjs';

const [which,path]=process.argv.slice(2);
assert(['candidate','control'].includes(which));
const base=new URL('../ready/lower.mjs',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==base.href)return result;
  let source=Buffer.from(result.source).toString();
  const edit=(key,value)=>{
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  };
  edit("async function prelude(format='iife',extend){",`async function prelude(format='iife',extend){
  const profile=format==='profile';
  if(profile)format='iife';`);
  edit('edits[name]=identity(contents);',`if(profile&&name==='gather.mjs')contents=instrument(contents);
      edits[name]=identity(contents);`);
  edit('extend?.modules(b);',`if(profile){
    extend.modules({onLoad(options,load){
      b.onLoad(options,args=>{
        const r=load(args);
        return {...r,contents:transport(r.contents)};
      });
    }});
  }else extend?.modules(b);`);
  return {...result,source:"import {instrument,transport} from '../critical/clock.mjs';\n"+source};
}});
const pass=await import(which==='control'?'../joins/lower.mjs':'./lower.mjs');
const {compile,stage}=await import('../arrival/site.mjs');
const {hash}=await import('../pins/lower.mjs');
hook.deregister();
const prelude=()=>pass.prelude('profile');
const observed={prelude,extra:{...which==='candidate'?pass.extra:{},...clocks}};
const original=hash(await pass.prelude());
if(path){
  await stage(path,observed);
  const {binding}=JSON.parse(readFileSync(join(path,'pins.json')));
  assert.notEqual(original,binding.operand.prelude);
}else{
  const {binding,next}=await compile(observed);
  console.log(JSON.stringify({original,binding,next}));
}
