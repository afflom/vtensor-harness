import {bind} from '../stream/bind.mjs';
import parent from '../../prism/stream/result.json' with {type:'json'};
bind(parent,'lanes',s=>s.stream);
