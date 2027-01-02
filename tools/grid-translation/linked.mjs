// Address formation and numerical reduction both use i16x8. Verify
// the producer up to its publication, then invoke the unchanged reduction
// checker on the consumer. Never discard instructions inside a reduction.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {layout} from '../grid-index/lower.mjs';

export function consumer(code,symbol){
  const {grid,words}=layout();
  const publication=code.findIndex(([op])=>op==='memory.copy');
  assert(publication>0);
  const producer=code.slice(0,publication);
  assert(!producer.some(([op])=>op.includes('dot')||op==='v128.load'||op.startsWith('call')));
  const keys=producer.filter(([op])=>op.startsWith('i16x8.'));
  const sequence=['splat','shl','extend_low_i8x16_u','shl','extend_low_i8x16_u'];
  assert(['prism_compact_s','prism_compact_xxs'].includes(symbol));
  if(symbol==='prism_compact_s')sequence.push('splat','ne');
  for(let i=0;i<words;i++)sequence.push('extract_lane_u');
  assert.deepEqual(keys.map(([op])=>op),sequence.map(op=>'i16x8.'+op));
  for(const [i,[op]] of producer.entries()){
    if(op==='i16x8.shl')assert.deepEqual(producer[i-1],['i32.const',String(grid)]);
  }
  const lanes=keys.slice(-words).map(([,lane])=>Number(lane));
  assert.deepEqual(lanes,Array.from({length:words},(_,i)=>words-1-i));
  const rest=code.slice(publication+1);
  assert(!rest.some(([op])=>op==='memory.copy'||op==='i16x8.extract_lane_u'));
  return rest;
}

export async function oracle(){
  const entry=new URL('../affine-dot/verify.mjs?grid-translation',import.meta.url);
  const parent=new URL('../affine-dot/linked.mjs',import.meta.url);
  const scoped=parent.href+entry.search;
  let installed=false;
  const hook=registerHooks({
    resolve(spec,ctx,next){
      const r=next(spec,ctx);
      return ctx.parentURL===entry.href&&r.url===parent.href?{...r,url:scoped}:r;
    },
    load(path,ctx,next){
      const r=next(path,ctx);
      if(path!==scoped)return r;
      installed=true;
      const source=replace(Buffer.from(r.source).toString(),'verifyPairs(code.slice(after),proof,false)',
        'verifyPairs(consumer(code.slice(after),symbol),proof,false)');
      return {...r,source:"import {consumer} from '../grid-translation/linked.mjs';\n"+source};
    }
  });
  try{
    const {numerical}=await import(entry);
    assert(installed);
    return numerical;
  }finally{hook.deregister();}
}
