// Observe a single new Chromium instance only. Page maps and PID data
// stay private to the qualification machine. No change to its worker.
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {snapshot} from '../residual/pressure.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};

const [build,out,folder]=process.argv.slice(2).map(p=>resolve(p));
const file=join(folder,'prism.img');
function owner(){
  const {dev,ino,ctimeNs,mtimeNs,size}=statSync(file,{bigint:true});
  assert.equal(size,BigInt(pin.volume.size));
  return {dev,ino,ctimeNs,mtimeNs,size};
}
const source=owner(),samples=[];
let pid,session;
export async function record(browser,index){
  const begin=performance.now();
  assert.deepEqual(owner(),source);
  session??=await browser.newBrowserCDPSession();
  const {processInfo}=await session.send('SystemInfo.getProcessInfo');
  const host=processInfo.filter(p=>p.type==='browser');
  assert.equal(host.length,1);
  pid??=host[0].id;
  assert(Number.isSafeInteger(pid)&&pid>0&&pid===host[0].id);
  const io=Object.fromEntries(readFileSync('/proc/'+pid+'/io','utf8').trim().split('\n').map(row=>{
    const [key,v]=row.split(': ');return [key,Number(v)];
  }));
  const pressure=snapshot();
  const page=Number(execFileSync('python3',['-IB','tools/backing/pages.py',file,String(source.size),join(out,samples.length+'.map')]));
  assert.deepEqual(owner(),source);
  const cpu=processInfo.map(({id,type,cpuTime})=>({id,type,cpuTime}));
  samples.push({index,pressure,page,readBytes:io.read_bytes,chars:io.rchar,cpu,probeMs:performance.now()-begin});
}
export function finish(){
  assert.equal(samples.length,3);
  assert.deepEqual(owner(),source);
  writeRecord(join(out,'snapshots.json'),samples);
}
