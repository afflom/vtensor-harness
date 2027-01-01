import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers as prior} from '../dependencies/materialize.mjs';
import {verify} from './verify.mjs';
export const layers=[...prior,{evidence:'prism/borrow',prepare:'tools/borrow/prepare.mjs'}];
if(import.meta.main){
  await verify('prism/borrow');
  materialize(resolve(process.argv[2]),layers);
}
