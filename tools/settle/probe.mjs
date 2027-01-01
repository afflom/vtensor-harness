// Reuse the qualified diagnostic launch and sealed provider construction.
// Route only the requested build through the measurement specialization.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const driver=new URL('../leaf-join/phase-run.mjs',import.meta.url);
const variant=process.argv[2];
assert(['control','candidate'].includes(variant));
const hooks=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==driver.href)return r;
  let s=Buffer.from(r.source).toString().replaceAll("from './phase.mjs'","from '../settle/clock.mjs'");
  const edit=(a,b)=>{
    assert.equal(s.split(a).length,2,a);
    s=s.replace(a,()=>b);
  };
  edit("['control','candidate','candidate','control']",JSON.stringify([variant]));
  if(variant==='candidate')edit("'rankOffers','rankPublishes'", "'leafReads','openedViews','requestedViews','joinedViews','demandProofJobs','demandProofBytes','rankOffers','rankPublishes'");
  return {...r,source:s};
}});
process.argv.splice(2,1);
try{await import(driver.href);}finally{hooks.deregister();}
