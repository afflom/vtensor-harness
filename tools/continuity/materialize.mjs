import {verify} from './verify.mjs';
import {resolve} from 'node:path';
import {materialize,words} from '../words/materialize.mjs';
export const layers=[
  words,{evidence:'prism/span-relations',prepare:'tools/relations/prepare.mjs'},
  {evidence:'prism/continuity',prepare:'tools/continuity/prepare.mjs'}
];
if(import.meta.main){
  verify('prism/continuity');
  materialize(resolve(process.argv[2]),layers);
}
