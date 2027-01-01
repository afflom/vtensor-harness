import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {fields as segments} from '../segments/telemetry.mjs';
import {hash} from '../pins/lower.mjs';
import {lower as parent,install} from '../ready/site.mjs';
import {prelude as prior,bundleTelemetry,replace} from '../ready/lower.mjs';
import previous from '../../prism/ready/lifecycle.json' with {type:'json'};
import {prelude} from './lower.mjs';
import {extra} from './fields.mjs';

async function compile(){
  const {compiled,...base}=await parent();
  assert.deepEqual(base,previous.binding);
  const name='weight-reader';
  const marker='const cells = { issuedBytes:0,';
  const admitted=replace(compiled[name],'issued.frame.capacity=pages.workerBytes;',
    'issued.frame.capacity=pages.workerBytes;issued.frame.spare=activation.available-activation.workers;');
  const code=compiled[name]=replace(admitted,marker,marker+
    Object.values(extra).map(key=>key+':0,').join(''));
  const fields={...base.operand.telemetry.fields,...extra};
  const telemetry=await bundleTelemetry({...segments,...fields});
  const next=await prelude();
  const binding={...base,modules:{...base.modules,[name]:identity(code)},operand:{...base.operand,
    prelude:hash(next),telemetry:{original:base.operand.telemetry.next,next:identity(telemetry),fields}}};
  return {compiled,binding,telemetry,next};
}
export async function lower(){
  const {compiled,binding}=await compile();
  return {compiled,...binding};
}
if(import.meta.main)await install(process.argv[2],previous,compile,prior);
