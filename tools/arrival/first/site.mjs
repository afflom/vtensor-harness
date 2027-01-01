import * as initial from './lower.mjs';
import {lower as compile,stage} from '../site.mjs';
export const lower=()=>compile(initial);
if(import.meta.main)await stage(process.argv[2],initial);
