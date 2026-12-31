import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/subwords/result.json' with {type:'json'};
extendProvider('native/continuous',parent,'^cargo --config .*build --locked','"$repo/native/continuous/lower.sh"');
import {readFileSync,writeFileSync} from 'node:fs';
import {separateChannels} from './channels.mjs';
const host='src/host/llama-server.mjs';
writeFileSync(host,separateChannels(readFileSync(host,'utf8')));
