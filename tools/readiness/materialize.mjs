import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../ordering/materialize.mjs';
import {verify} from './verify.mjs';

export const layers=[...prior,{evidence:'prism/readiness',prepare:'tools/readiness/prepare.mjs'}];
if(import.meta.main){
  verify('prism/readiness');
  materialize(resolve(process.argv[2]),layers);
}
