// First service after losing an exclusively prepared representation.
// The publication join retires the previous raw lease. Both encoded
// execution and publication need that source again. Publication includes
// execution. Compare either with the same service using the retained rank.
import {support,lowerSupport} from './support.mjs';

export function reentry(){
  const inputs={reload:'micros',encoded:'micros',publication:'micros',borrow:'micros'};
  const clock={args:['micros','micros'],result:'micros',pure:true};
  const plan=support({inputs,operators:{serial:clock,earlier:clock,loss:clock},expressions:{
    service:['earlier','encoded','publication'],
    displaced:['serial','reload','service'],
    outstanding:['loss','displaced','borrow']
  },roots:['outstanding']});
  const parameters=Object.keys(inputs);
  const {lines,outputs}=lowerSupport(plan,parameters,{
    serial:(a,b)=>a+'+'+b,
    earlier:(a,b)=>'Math.min('+a+','+b+')',
    loss:(a,b)=>'Math.max(0,'+a+'-'+b+')'
  });
  const source='('+parameters+')=>{'+lines.join('')+'return '+outputs[0]+';}';
  return {key:plan.key,source};
}

// One observation spans the whole concurrent gather. A mixed gather
// provides no independent time for just the already verified subset.
export function recovery(){
  const inputs={priorTime:'micros',priorCount:'leaves',metadata:'micros',wait:'micros',read:'leaves',verified:'leaves'};
  const both=unit=>({args:[unit,unit],result:unit,pure:true});
  const plan=support({inputs,operators:{
    time:both('micros'),count:both('leaves'),
    exact:{args:['leaves','leaves'],result:'evidence',pure:true},
    elapsed:{args:['evidence','micros'],result:'micros',pure:true},
    measured:{args:['evidence','leaves'],result:'leaves',pure:true}
  },expressions:{
    ready:['exact','read','verified'],duration:['time','metadata','wait'],
    observed:['elapsed','ready','duration'],samples:['measured','ready','read'],
    total:['time','priorTime','observed'],count:['count','priorCount','samples']
  },roots:['total','count']});
  const plus=(x,y)=>x+'+'+y,select=(x,y)=>x+'?'+y+':0';
  const {lines,outputs}=lowerSupport(plan,Object.keys(inputs),{time:plus,count:plus,
    exact:(n,v)=>n+'>0&&'+v+'===0',elapsed:select,measured:select});
  const source='('+Object.keys(inputs)+')=>{'+lines.join('')+'return ['+outputs+'];}';
  return {key:plan.key,source};
}
