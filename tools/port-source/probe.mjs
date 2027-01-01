import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {clocks} from './clock.mjs';
import {metrics} from './history-probe.mjs';
const fields=[...Object.values(clocks),...metrics,'sourceBinds','sourceJoins','peerViews','proofLanes',
  'localBytes','leafReads','operandPlacedBytes','peerViewBytes'];
const driver=new URL('../leaf-join/phase-run.mjs',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==driver.href)return r;
  let s=Buffer.from(r.source).toString();
  s=replace(s,"['control','candidate','candidate','control']","['bindings']");
  s=replace(s,'...Object.values(clocks)',fields.map(k=>JSON.stringify(k)).join(','));
  return {...r,source:s};
}});
try{await import(driver);}finally{hook.deregister();}
