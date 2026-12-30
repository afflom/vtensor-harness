import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/readiness/result.json' with {type:'json'};
extendProvider('native/equations',parent,'^cargo --config .*build --locked','"$repo/native/equations/lower.sh"');
