import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const [qwen,muse]=process.argv.slice(2);
const group=(path,names)=>Object.fromEntries(names.map(n=>[n,JSON.parse(readFileSync(join(path,n+'.json')))]));
console.log(JSON.stringify({qwen:group(qwen,['evaluate','restore','resolve']),
  muse:group(muse,['save','resume'])},null,2));
