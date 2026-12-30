import {resolve} from 'node:path';
import {materialize,words} from '../words/materialize.mjs';
materialize(resolve(process.argv[2]),[
  words,{evidence:'prism/span-relations',prepare:'tools/relations/prepare.mjs'}
]);
