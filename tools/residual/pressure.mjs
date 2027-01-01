// Host observations for the Linux Chromium qualification rig only.
// No host sampling or filesystem dependency in the delivered image.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadavg,freemem} from 'node:os';
const domains=['cpu','memory','io'];
export function snapshot(){
  const pressure=Object.fromEntries(domains.map(k=>{
    const row=readFileSync('/proc/pressure/'+k,'utf8').match(/^some .* total=(\d+)$/m);
    assert(row,'Missing host pressure observation');
    return [k,Number(row[1])];
  }));
  return {load:loadavg(),free:freemem(),pressure};
}
export function stalls({before,after}){
  return Object.fromEntries(domains.map(key=>{
    const [a,b]=[before,after].map(s=>s.pressure[key]);
    assert(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&b>=a&&a>=0,'Invalid pressure interval');
    return [key,b-a];
  }));
}
