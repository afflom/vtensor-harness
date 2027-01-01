import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/borrow/result.json' with {type:'json'};
extendProvider('native/factors',parent,'^cargo --config .*build --locked','"$repo/native/factors/lower.sh"');
