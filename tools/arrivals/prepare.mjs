import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/rows/result.json' with {type:'json'};
extendProvider('native/arrivals',parent,'^cargo --config .*build --locked','"$repo/native/arrivals/lower.sh"');
