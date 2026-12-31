import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../lanes/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/subwords',prepare:'tools/subwords/prepare.mjs'}];
if(import.meta.main){
  verify('prism/subwords');
  materialize(resolve(process.argv[2]),layers);
}
