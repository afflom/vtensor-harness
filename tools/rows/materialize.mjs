import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../witness/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/rows',prepare:'tools/rows/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/rows');
  materialize(resolve(process.argv[2]),layers);
}
