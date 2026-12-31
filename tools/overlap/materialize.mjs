import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../cohort/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/overlap',prepare:'tools/overlap/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/overlap');
  materialize(resolve(process.argv[2]),layers);
}
