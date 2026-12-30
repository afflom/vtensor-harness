import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers} from '../resolution/materialize.mjs';
import {verify} from './verify.mjs';

verify('prism/coordinates');
materialize(resolve(process.argv[2]),[
  ...layers,{evidence:'prism/coordinates',prepare:'tools/coordinates/prepare.mjs'}
]);
