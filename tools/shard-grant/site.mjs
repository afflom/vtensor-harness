import * as pass from './lower.mjs';
import {prelude as prior} from '../settle/lower.mjs';
import baseline from '../../prism/settle/lifecycle.json' with {type:'json'};
import {compile as previous} from '../arrival/site.mjs';
import {install} from '../ready/site.mjs';
import {identity} from '../../src/prism/intent.mjs';
export async function compile(){
  const output=await previous(pass),name='weight-reader';
  output.compiled[name]=pass.page(output.compiled[name]);
  output.binding.modules[name]=identity(output.compiled[name]);
  return output;
}
export async function lower(){
  const {compiled,binding}=await compile();
  return {compiled,...binding};
}
if(import.meta.main)await install(process.argv[2],baseline,compile,prior);
