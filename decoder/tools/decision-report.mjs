import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const load=name=>JSON.parse(readFileSync(join(process.argv[2],name+'.json')));
const sample=name=>({direct:load(name+'-residual-direct'),verified:load(name+'-residual-verified')});
console.log(JSON.stringify({branch:{...sample('branch'),eager:load('branch-residual-eager'),repeat:load('repeat')},
  control:sample('control'),save:load('save'),resume:load('resume'),choice:load('selected')},null,2));
