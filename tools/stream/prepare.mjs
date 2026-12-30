import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/equations/result.json' with {type:'json'};
extendProvider('native/stream',parent,'^cargo --config .*build --locked','"$repo/native/stream/lower.sh"');
