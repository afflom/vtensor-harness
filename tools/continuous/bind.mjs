import {bind} from '../stream/bind.mjs';
import parent from '../../prism/subwords/result.json' with {type:'json'};
bind(parent,'continuous',s=>s.subwords);
