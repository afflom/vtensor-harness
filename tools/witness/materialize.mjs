import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../overlap/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/witness',prepare:'tools/witness/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/witness');
  materialize(resolve(process.argv[2]),layers);
}
