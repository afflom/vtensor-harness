import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../stream/materialize.mjs';
import {verify} from './verify.mjs';

export const layers=[...prior,{evidence:'prism/lanes',prepare:'tools/lanes/prepare.mjs'}];
if(import.meta.main){
  verify('prism/lanes');
  materialize(resolve(process.argv[2]),layers);
}
