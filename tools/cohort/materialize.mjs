import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../activation/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/cohort',prepare:'tools/cohort/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/cohort');
  materialize(resolve(process.argv[2]),layers);
}
