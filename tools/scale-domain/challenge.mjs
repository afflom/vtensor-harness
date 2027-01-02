// Adversarial operands for the existing Q6_K ABI. Compare both linked
// visitors against the exact natural-coordinate sum on sparse integer data.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {GGML_TYPES} from '../../src/packer/gguf-uorc-packer.mjs';
import {replace} from '../ready/lower.mjs';
import {derive} from './lower.mjs';

const {domain:{lanes,group,code},families}=derive();
const suffix=families.find(f=>f.encoding==='SignedSix').name;
const type=Object.values(GGML_TYPES).find(t=>'prism_'+t.name.toLowerCase()===suffix);
const half=group/2,step=half/2;
assert.equal(type.blockElements,lanes);
function encode(w,s){
  const raw=new Uint8Array(type.superBlockBytes);
  const low=lanes/2,high=lanes/4;
  for(let j=0;j<lanes;j++){
    const q=w[j]+code;
    assert(q>=0&&q<code*2);
    const pair=j%(2*group),bank=Math.floor(j/(4*group));
    raw[bank*group*2+pair]|=(q&15)<<((Math.floor(j/(2*group))%2)*4);
    raw[low+bank*group+j%group]|=(q>>4)<<(Math.floor(j/group)%4*2);
  }
  raw.set(s,low+high);
  new DataView(raw.buffer).setUint16(raw.length-2,0x3c00,true); // binary16 one
  return raw;
}
export function cases(){
  const sample=()=>({w:new Int8Array(lanes),x:new Int8Array(lanes),s:new Int8Array(lanes/half)});
  const scale=sample(),activation=sample(),center=sample(),limits=sample();
  scale.w[step]=1;
  scale.x.fill(1);
  scale.s.set([1,2]);
  activation.w[0]=activation.x[0]=activation.s[0]=1;
  for(let j=0;j<lanes-half;j+=step){
    center.w[j]=code-1;
    center.x[j]=-128;
  }
  center.s.fill(-128);
  center.s[center.s.length-1]=1;
  center.x[lanes-half]=center.w[lanes-half]=1;
  for(let j=0;j<lanes;j+=step){
    limits.w[j]=-code;
    limits.x[j]=-128;
  }
  limits.s.fill(-128);
  return Object.entries({scale,activation,center,limits}).map(([name,{w,x,s}])=>{
    const exact=w.reduce((v,c,j)=>v+c*x[j]*s[Math.floor(j/half)],0);
    assert.equal(Math.fround(exact),exact);
    return {name,exact,x,data:encode(w,s)};
  });
}

async function probe(root){
  const path=new URL('../coefficient-grant/rows.mjs?challenge',import.meta.url);
  const inner=new URL('../scaled/rows.mjs',import.meta.url);
  const hooks=registerHooks({load(id,ctx,next){
    const r=next(id,ctx);
    if(id!==path.href&&id!==inner.href)return r;
    let source=Buffer.from(r.source).toString();
    if(id===path.href){
      const index=source.indexOf('const [work,folder]=');
      assert(index>0);
      source=source.slice(0,index)+'export {provider};';
    }else{
      source=replace(source,'bind({suffix,width,rows,data})','bind({suffix,width,rows,data,codes})');
      source=replace(source,'x[k]=k+j+b;','x[k]=codes[k];');
      source=replace(source,'return {ms,digest:', 'return {answer:values[0],ms,digest:');
    }
    return {...r,source};
  }});
  const {provider}=await import(path.href).finally(()=>hooks.deregister());
  const rows=cases();
  return ['control','candidate'].map(arm=>{
    const {module,bind}=provider(join(root,arm,'esm/wasm/wllama.wasm'));
    const outputs=rows.map(({name,exact,x,data})=>{
      const {answer}=bind({suffix,width:lanes,rows:1,data,codes:x})(1);
      assert.equal(answer,exact,name);
      return {name,answer};
    });
    return {module,outputs};
  });
}
if(import.meta.main)console.log(JSON.stringify(await probe(process.argv[2])));
