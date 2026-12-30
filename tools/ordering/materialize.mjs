import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../coordinates/materialize.mjs';
import {verify} from './verify.mjs';

export const layers=[...prior,{evidence:'prism/ordering',prepare:'tools/ordering/prepare.mjs'}];
if(import.meta.main){
  verify('prism/ordering');
  materialize(resolve(process.argv[2]),layers);
}
