import * as pass from './lower.mjs';
import {prelude} from '../settle/lower.mjs';
import baseline from '../../prism/settle/lifecycle.json' with {type:'json'};
import {compile,lower as derive} from '../arrival/site.mjs';
import {install} from '../ready/site.mjs';
export const lower=()=>derive(pass);
if(import.meta.main)await install(process.argv[2],baseline,()=>compile(pass),prelude);
