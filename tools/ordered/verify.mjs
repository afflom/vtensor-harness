import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {graph,sources,read,assess,decide} from '../headers/verify.mjs';
import {block,price} from '../occupancy/verify.mjs';
import {validate} from '../port-overlap/confirm.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {lower} from './lower.mjs';
import control from '../../prism/shell/compiled.json' with {type:'json'};
import projection from '../../prism/offline/project.json' with {type:'json'};

const files=['prism/obligations/ordered.mjs','prism/obligations/volume.mjs','src/prism/ordered-source.mjs',
  'src/prism/package-source.mjs','src/prism/image-source.mjs','src/prism/volume.mjs',
  'tools/image/stream-check.mjs','tools/image/stream.mjs','tools/occupancy/measure.py','tools/occupancy/verify.mjs',
  'tools/package-source/chat.mjs','tools/package-source/verify.mjs','tools/column-domain/settle.mjs',
  'tools/column-domain/resolve.mjs','tools/residual/pressure.mjs','tools/shell/compile.mjs','tools/ready/lower.mjs',
  ...['trial.mjs','site.sh','control.mjs','verify.mjs'].map(f=>'tools/headers/'+f),
  ...['lower.mjs','prepare.mjs','run.sh','verify.mjs'].map(f=>'tools/ordered/'+f)];
export function compare(first,reverse){
  // The only different dependency is before the verified snapshot. Price
  // complete launches and through-answer clocks. Report submitted clocks
  // separately so a launch saving never counts as a kernel improvement.
  const delivery=decide(first,reverse);
  const submitted=price(first,reverse);
  return {delivery,submitted,eligible:delivery.gate.eligible};
}
export async function verify(dir,action='check'){
  const trials=block(dir,'first');
  const binding=read(dir,'binding');
  assert.deepEqual(binding,lower().binding);
  assert.deepEqual(read(dir,'projection'),projection);
  const plan=validate(graph([
    ['original',[],{trials,binding,projection,control,candidate:read(dir,'candidate'),price:assess(trials)}],
    ['reverse',['original'],{sources:sources(files),order:trials.map(r=>r.arm==='control'?'candidate':'control')}],
    ['confirmation',['reverse'],{admission:'delivery',diagnostic:'submitted',
      checks:['independent','combined','omit each adjacent pair']}]
  ]));
  if(action==='commit'){
    assert(!existsSync(join(dir,'protocol.json'))&&!existsSync(join(dir,'reverse-0.json')));
    writeRecord(join(dir,'protocol.json'),await issue(plan));
  }
  return check(plan,read(dir,'protocol'));
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
