// Count the representation visits of a projection before choosing when
// to prepare its successor. Counts describe work, never numerical equality.
import assert from 'node:assert/strict';
import {support,lowerSupport} from './support.mjs';
import {linear} from './linear.mjs';

export function visits(scope,difference){
  const {program:single,independent}=linear(scope,difference);
  assert.equal(independent.length,1);
  assert.equal(single.manifest.steps.length,1);
  assert.equal(single.manifest.steps[0].operation,'unit');
  const op=(result,...args)=>({args,result,pure:true});
  const inputs={columns:'extent',width:'extent',raw:'flag',rank:'flag'};
  // Fully ranked inputs borrow on every strip. A new publication writes
  // only its first strip. All remaining visits use the encoded operand.
  const expressions={
    strips:['divide','columns','width'],last:['tail','columns','width'],
    one:['unit','last'],borrow:['without','rank','raw'],publish:['both','rank','raw'],
    readers:['choose','borrow','strips'],writers:['indicator','publish'],
    prepared:['add','readers','writers'],encoded:['subtract','strips','prepared'],
    unitTail:['select','one','encoded'],unitWidth:['unit','width'],
    direct:['pick','unitWidth','encoded','unitTail'],shared:['subtract','encoded','direct'],
    first:['head','columns','width'],written:['volume','publish','first'],
    borrowed:['volume','borrow','columns']
  };
  const roots=['direct','shared','writers','readers','written','borrowed'];
  const program=support({inputs,operators:{
    divide:op('visits','extent','extent'),tail:op('extent','extent','extent'),
    head:op('extent','extent','extent'),unit:op('flag','extent'),
    without:op('flag','flag','flag'),both:op('flag','flag','flag'),
    choose:op('visits','flag','visits'),indicator:op('visits','flag'),
    add:op('visits','visits','visits'),subtract:op('visits','visits','visits'),
    select:op('visits','flag','visits'),pick:op('visits','flag','visits','visits'),
    volume:op('extent','flag','extent')
  },expressions,roots});
  return {program,single:single.key,parameters:Object.keys(inputs),roots};
}

export function fold({program,roots,parameters},width){
  assert(Number.isSafeInteger(width)&&width>0);
  const conditional=(a,b)=>a+'?'+b+':0';
  const {lines,outputs}=lowerSupport(program,parameters.map(n=>n==='width'?String(width):n),{
    divide:(a,b)=>'Math.ceil('+a+'/'+b+')',head:(a,b)=>'Math.min('+a+','+b+')',
    tail:(a,b)=>'('+a+'-1)%'+b+'+1',unit:x=>x+'===1',
    without:(a,b)=>a+'&&!'+b,both:(a,b)=>a+'&&'+b,choose:conditional,
    indicator:x=>'Number('+x+')',add:(a,b)=>a+'+'+b,subtract:(a,b)=>a+'-'+b,
    select:(a,b)=>'Number('+a+'&&'+b+'>0)',pick:(a,b,c)=>a+'?'+b+':'+c,
    volume:conditional
  });
  assert.equal(outputs.length,roots.length);
  return {init:'let '+roots.map(n=>n+'=0').join(',')+';',
    accumulate:lines.concat(roots.map((n,i)=>n+'+='+outputs[i]+';')).join('\n'),
    fields:roots.join(',')};
}
