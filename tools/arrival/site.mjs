import {lower as parent} from '../joins/site.mjs';
import assert from 'node:assert/strict';
import {prelude as prior} from '../joins/lower.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {fields as segments} from '../segments/telemetry.mjs';
import {hash} from '../pins/lower.mjs';
import {install} from '../ready/site.mjs';
import {bundleTelemetry,replace} from '../ready/lower.mjs';
import previous from '../../prism/joins/lifecycle.json' with {type:'json'};
import * as residual from './lower.mjs';

export async function compile({prelude,extra}){
  const {compiled,...base}=await parent();
  assert.deepEqual(base,previous.binding);
  const name='weight-reader';
  const marker='const cells = { issuedBytes:0,';
  const code=compiled[name]=replace(compiled[name],marker,marker+
    Object.values(extra).map(key=>key+':0,').join(''));
  const fields={...base.operand.telemetry.fields,...extra};
  const telemetry=await bundleTelemetry({...segments,...fields});
  const next=await prelude();
  const binding={...base,modules:{...base.modules,[name]:identity(code)},operand:{...base.operand,
    prelude:hash(next),telemetry:{original:base.operand.telemetry.next,next:identity(telemetry),fields}}};
  return {compiled,binding,telemetry,next};
}
export async function lower(pass=residual){
  const {compiled,binding}=await compile(pass);
  return {compiled,...binding};
}
export async function stage(root,pass){
  await install(root,previous,()=>compile(pass),prior);
}
if(import.meta.main)await stage(process.argv[2],residual);
