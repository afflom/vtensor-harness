import {resolve} from 'node:path';
import {materialize} from '../words/materialize.mjs';
import {layers} from '../continuity/materialize.mjs';
import {verify} from './verify.mjs';

verify('prism/resolution');
materialize(resolve(process.argv[2]),[
  ...layers,{evidence:'prism/resolution',prepare:'tools/resolution/prepare.mjs'}
]);
