import {bind} from '../stream/bind.mjs';
import parent from '../../prism/lanes/result.json' with {type:'json'};
bind(parent,'subwords',s=>s.lanes);
