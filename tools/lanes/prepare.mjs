import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/stream/result.json' with {type:'json'};
extendProvider('native/lanes',parent,'^cargo --config .*build --locked','"$repo/native/lanes/lower.sh"');
