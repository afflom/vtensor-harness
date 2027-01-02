// Specialize the published prelude before bundling. This observer runs
// only in the separate causal audit. No pointer, payload or activation is
// exported. Claim numbers have meaning only within this worker lifetime.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {replace,bind} from '../ready/lower.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const target=new URL('../settle/lower.mjs?debt',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  return url!==target.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const pass=await import(target).finally(()=>hook.deregister());
export async function compiled(specialize){
  return pass.parent.bundle('iife',{lower:(name,source)=>specialize(name,pass.lower(name,source)),modules(b){
    b.onLoad({filter:/\/src\/prism\/lifetime\.mjs$/},({path,suffix})=>({contents:specialize("lifetime.mjs",readFileSync(path,"utf8"),suffix),loader:"js"}));
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:pass.dispatch(),loader:'js'}));
  }});
}

export function observe(name,text){
  const edit=(from,to)=>{text=replace(text,from,to);};
  if(name==='residency.mjs'){
    text='let serial=0;globalThis.prismLedger=[];\n'+text;
    edit('entries.add(p);','p.serial=++serial;globalThis.prismLedger.push(["claim",p.serial,bytes,immutable]);entries.add(p);');
    edit('entries.delete(p);','globalThis.prismLedger.push(["end",p.serial]);entries.delete(p);');
    edit('disposers.get(p)(p);','globalThis.prismLedger.push(["retire",p.serial]);disposers.get(p)(p);');
  }
  if(name==='executable.mjs'){
    edit('displaced+=price.bytes;',`globalThis.prismLedger.push(["admit",p.offer.serial,savings,price.micros,victims.map(v=>v.serial)]);
      displaced+=price.bytes;`);
    edit('p.pending=true;',`globalThis.prismLedger.push(["writer",old.serial,offer.serial]);p.pending=true;`);
    edit('costs.rankPublishes++;','globalThis.prismLedger.push(["publish",old.serial,offer.serial]);costs.rankPublishes++;');
    edit('costs.rankIncomplete++;','globalThis.prismLedger.push(["abort",old.serial,offer.serial]);costs.rankIncomplete++;');
  }
  if(name==='gather.mjs'){
    edit('confirm({selection:response.receipt,',`confirm({trace:globalThis.prismLedger.splice(0),claims:offsets.map(o=>selected.get(o).physical.offer.serial),selection:response.receipt,`);
  }
  return text;
}
export async function build(root,change=(name,text)=>text){
  const file=join(root,'esm/index.js');
  const original=readFileSync(file,'utf8');
  const base=await pass.prelude('iife');
  assert.equal(await compiled((name,text)=>text),base);
  const next=await compiled(change);
  const {output,proof}=bind(original,base,next,prior);
  return {output,proof};
}
if(import.meta.main)console.log((await build(process.argv[2],observe)).proof);

export function shadow(name,text,suffix){
  if(name==='lifetime.mjs'&&!suffix)return text;
  return observe(name,price(name,text,true));
}
import {price} from './price.mjs';
