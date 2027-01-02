// A transport claim has the lifetime of the acquired leaf, not the
// lifetime of the joined publication. Derive its independent axis from
// the actual proof graph, then lower the available concurrency in bytes.
import assert from 'node:assert/strict';
import {overlap} from './overlap.mjs';
import {support,lowerSupport} from './support.mjs';

export function credit(manifest,difference){
  const {independent,read,service,barrier}=overlap(manifest,difference);
  const {steps,release}=manifest;
  assert.deepEqual(release[service],[read]);
  assert(!steps[barrier].axes.some(a=>independent.includes(a)));
  const op=(result,...args)=>({result,args,pure:true});
  const plan=support({
    inputs:{grant:'bytes',held:'leaves',issued:'leaves',stride:'bytesPerLeaf',idle:'leaves',waiting:'leaves'},
    operators:{sum:op('leaves','leaves','leaves'),occupy:op('bytes','leaves','bytesPerLeaf'),
      residual:op('bytes','bytes','bytes'),fit:op('leaves','bytes','bytesPerLeaf'),
      spare:op('leaves','leaves','leaves'),joint:op('leaves','leaves','leaves')},
    expressions:{live:['sum','held','issued'],used:['occupy','live','stride'],
      free:['residual','grant','used'],physical:['fit','free','stride'],ports:['spare','idle','waiting'],ready:['joint','physical','ports']},
    roots:['ready']
  });
  const {lines,outputs:[result]}=lowerSupport(plan,['grant','held','issued','stride','idle','waiting'],{
    sum:(a,b)=>a+'+'+b,occupy:(n,w)=>n+'*'+w,residual:(n,b)=>n+'-'+b,
    fit:(n,w)=>'Math.floor('+n+'/'+w+')',spare:(a,b)=>'Math.max(0,'+a+'-'+b+')',joint:(a,b)=>'Math.min('+a+','+b+')'
  });
  const body=lines.join('\n')+'\nreturn '+result+';';
  return {independent,read,service,barrier,key:plan.key,body};
}
