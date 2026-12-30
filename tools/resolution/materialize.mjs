import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../continuity/materialize.mjs';
import {verify} from './verify.mjs';

export const layers=[...prior,{evidence:'prism/resolution',prepare:'tools/resolution/prepare.mjs'}];
if(import.meta.main){
  verify('prism/resolution');
  materialize(resolve(process.argv[2]),layers);
}
