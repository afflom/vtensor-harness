// This trial identifies a rig effect. It can never select a Pages worker.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {graph,sources,read} from '../headers/verify.mjs';
import {stalls} from '../residual/pressure.mjs';
import {inspect} from '../package-source/verify.mjs';

const files=['tools/volume-grant/backing.mjs','tools/volume-grant/backing.sh',
  'tools/volume-grant/host.mjs','tools/headers/trial.mjs','tools/package-source/chat.mjs',
  'tools/occupancy/measure.py','tools/residual/pressure.mjs'];
const order=['forward-automation','forward-chromium','reverse-chromium','reverse-automation'];
async function seal(dir,name,plan,submit){
  const path=join(dir,name+'.json');
  if(submit){
    assert(!existsSync(path));
    writeRecord(path,await issue(plan));
  }
  return check(plan,read(dir,name));
}
export async function host(dir,action){
  const released=read('prism/shell','compiled');
  if(action==='commit')assert(!existsSync(join(dir,'backing-'+order[0]+'.json')));
  const protocol=await seal(dir,'host-protocol',graph([
    ['app',[],released],['launch',['app'],{sources:sources(files),order}]
  ]),action==='commit');
  if(action==='commit')return protocol;
  const runs=order.map(key=>{
    const name='backing-'+key;
    const row=read(dir,name),usage=read(dir,name+'.usage');
    assert.equal(row.arm,'control');
    assert.equal(row.address,released.address);
    inspect(row.chat);
    const {backing}=row.chat;
    assert.equal(backing.disabled,key.endsWith('-automation'));
    assert(backing.version);
    for(const pool of ['shared','temporary']){
      const {type,availableBytes}=backing.initial[pool];
      assert(Number.isSafeInteger(type)&&Number.isSafeInteger(availableBytes)&&availableBytes>0);
    }
    for(const field of ['utime','stime','inblock','oublock','maxrss','majflt'])
      assert(Number.isFinite(usage[field])&&usage[field]>=0);
    assert(row.wallMs>=row.chat.activationMs+row.chat.completionMs);
    return {row,usage,stalls:stalls(row)};
  });
  assert.equal(new Set(runs.map(r=>r.row.chat.backing.version)).size,1);
  const [a,b,c,d]=runs;
  return seal(dir,'host',graph([
    ['protocol',[],protocol],['forward',['protocol'],[a,b]],['reverse',['protocol'],[c,d]]
  ]),action==='issue');
}
if(import.meta.main)console.log(await host(...process.argv.slice(2)));
