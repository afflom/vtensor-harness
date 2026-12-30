import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../readiness/materialize.mjs';
import {verify} from './verify.mjs';

export const layers=[...prior,{evidence:'prism/equations',prepare:'tools/equations/prepare.mjs'}];
if(import.meta.main){
  verify('prism/equations');
  materialize(resolve(process.argv[2]),layers);
}
