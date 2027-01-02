// Separate proof support from the physical demand still occupying the
// owner. Never wait for a peer before starting another independent read.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {compile,link,lower} from './lower.mjs';
import {proofOwner,placementOwner,lowerPlacement} from '../../prism/obligations/proof-owner.mjs';
const plan=placementOwner();
export function project(name,text){
  let src=lower(name,text);
  if(name==='lanes.mjs'){
    src=replace(src,'function batch(count){','function batch(count,busy){');
    return replace(src,'if(remaining){','if(busy()){');
  }
  if(name!=='gather.mjs')return src;
  const placed='const grant=place(key,bytes);';
  const body=src.split('const reads = await Promise.allSettled(keys.map(async key => {')[1].split('}));')[0];
  assert(body.indexOf(placed)>body.indexOf('await arrival;'));
  assert(body.indexOf(placed)<body.indexOf('if (!proof)'));
  assert(body.indexOf('if (!proof)')<body.indexOf('await verify(key,placed)'));
  const predicate=lowerPlacement(plan,'keys.length','delivered');
  src=replace(src,'let open=0;const verify=team.batch(()=>open);',
    'let open=0,delivered=0;const verify=team.batch(()=>open,()=>{'+predicate+'});');
  return replace(src,placed,placed+'++delivered;');
}
export const prelude=observe=>compile(project,observe);
export const build=src=>link(src,prelude,[proofOwner().key,plan.key]);
if(import.meta.main){
  const file=join(process.argv[2],'esm/index.js');
  const {binding,output}=await build(readFileSync(file,'utf8'));
  writeFileSync(file,output);
  console.log(JSON.stringify(binding,null,2));
}
