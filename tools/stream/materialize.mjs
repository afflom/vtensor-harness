import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../equations/materialize.mjs';
import {verify} from './verify.mjs';

export const layers=[...prior,{evidence:'prism/stream',prepare:'tools/stream/prepare.mjs'}];
if(import.meta.main){
  verify('prism/stream');
  materialize(resolve(process.argv[2]),layers);
}
