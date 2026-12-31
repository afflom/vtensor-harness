import {bind} from '../stream/bind.mjs';
import parent from '../../prism/rows/result.json' with {type:'json'};
bind(parent,'arrivals',s=>s.continuous);
