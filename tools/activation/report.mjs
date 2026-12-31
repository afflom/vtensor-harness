import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';
export async function table(dir){
  await verify(dir);
  const record=key=>JSON.parse(readFileSync(join(dir,key+'.json')));
  const {linux,web,pairs}=record('scans');
  const fresh=record('browser-pair');
  const lines=['| Seconds | RC 13 first | RC 14 second | RC 14 first | RC 13 second | RC 13 mean | RC 14 mean |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
  const row=(name,runs,value)=>{
    const [a,b,c,d]=runs.map(value);
    const cells=[a,b,c,d,(a+d)/2,(b+c)/2].map(n=>(n/1000).toFixed(2));
    lines.push('| '+[name,...cells].join(' | ')+' |');
  };
  row('Linux checkpoint verification',linux.filter(t=>t.provider==='original'||t.workers>1),r=>r.elapsedMs);
  row('Linux launch to ready',pairs,r=>r.readyMs);
  row('Linux request to settled answer',pairs,r=>r.runs[0].elapsedMs);
  row('Linux launch to settled answer',pairs,r=>r.dispatchMs+r.runs[0].elapsedMs);
  row('Chromium fixed bytes in isolation',web,r=>r.elapsedMs);
  row('Chromium fixed bytes in fresh session',fresh,r=>r.verifyMs);
  row('Chromium uncached inference',fresh,r=>r.elapsedMs);
  row('Chromium launch to result',fresh,r=>r.throughResultMs);
  return lines.join('\n');
}
if(import.meta.main)console.log(await table(process.argv[2]));
