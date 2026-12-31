import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/lanes/result.json' with {type:'json'};
extendProvider('native/join',parent,'^cargo --config .*build --locked','"$repo/native/join/lower.sh"');
