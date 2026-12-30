import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../resolution/materialize.mjs';
import {verify} from './verify.mjs';

export const layers=[...prior,{evidence:'prism/coordinates',prepare:'tools/coordinates/prepare.mjs'}];
if(import.meta.main){
  verify('prism/coordinates');
  materialize(resolve(process.argv[2]),layers);
}
