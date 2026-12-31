import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../continuous/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/activation',prepare:'tools/activation/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/activation');
  materialize(resolve(process.argv[2]),layers);
}
