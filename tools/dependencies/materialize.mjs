import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../rows/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/dependencies',prepare:'tools/dependencies/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/dependencies');
  materialize(resolve(process.argv[2]),layers);
}
