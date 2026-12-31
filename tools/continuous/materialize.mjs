import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../subwords/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/continuous',prepare:'tools/continuous/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/continuous');
  materialize(resolve(process.argv[2]),layers);
}
