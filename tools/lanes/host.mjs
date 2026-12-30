import {readFileSync} from 'node:fs';
import {host} from '../stream/host.mjs';
import {verify} from '../stream/verify.mjs';
import parent from '../../prism/stream/result.json' with {type:'json'};
verify('prism/stream');
host(readFileSync(process.argv[2]),process.argv[3],parent.build);
