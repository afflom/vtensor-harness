import * as pass from './lower.mjs';
import {lower as compile,stage} from '../arrival/site.mjs';
export const lower=()=>compile(pass);
if(import.meta.main)await stage(process.argv[2],pass);
