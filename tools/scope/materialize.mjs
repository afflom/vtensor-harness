import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../borrow/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/scope',prepare:'tools/scope/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/scope');
  materialize(resolve(process.argv[2]),layers);
}
