// Which peer jobs have an exclusive destination? A known coordinate alone
// is enough for a read, but it confers no authority over a future heap.
import {support,lowerSupport} from './support.mjs';
import {demand} from './demand.mjs';
import assert from 'node:assert/strict';

export function destination(laws){
  const inputs={issued:'fact',witnessed:'fact',port:'fact',reservation:'fact'};
  const selection=support({inputs,operators:{
    both:{args:['fact','fact'],result:'fact',pure:true},
    free:{args:['fact'],result:'fact',pure:true}
  },expressions:{missing:['free','issued'],fresh:['free','witnessed'],claim:['both','missing','fresh'],
    owned:['both','port','reservation'],borrow:['both','claim','owned']},roots:['borrow']});
  const {lines,outputs}=lowerSupport(selection,Object.keys(inputs),{
    both:(a,b)=>a+'&&'+b,free:a=>'!'+a
  });
  const leaf=['generation','payload'],ticket=[...leaf,'lease'],use=[...ticket,'column'];
  const step=(op,inputs,output)=>({inputs,output,law:laws[op]});
  const plan=demand({axes:use,sources:[
    ['address','coordinate','immutable',leaf],['permit','ownership','state',ticket],
    ['subscriber','consumer','seed',use]],
    instructions:{
      read:step('read',['coordinate'],'bytes'),
      prove:step('prove',['location'],'digest'),
      place:step('place',['bytes','ownership'],'location'),
      accept:step('accept',['location','digest','ownership'],'receipt'),
      expose:step('expose',['receipt','consumer'],'view')
    },nodes:{range:['read','address'],proof:['prove','write'],write:['place','range','permit'],
      reply:['accept','write','proof','permit'],view:['expose','reply','subscriber']},
    observations:[['view','view',use]]});
  const {steps,release}=plan.manifest;
  const get=op=>steps.find(s=>s.op===op);
  for(const [name,axes] of [['read',leaf],['prove',ticket],['place',ticket],['accept',ticket],['expose',use]])
    assert.deepEqual(get(name).axes,axes.map(a=>use.indexOf(a)));
  assert(release[get('place').step].includes(get('read').step));
  assert.equal(get('prove').args[0].step,get('place').step);
  assert.equal(get('expose').args[0].step,get('accept').step);
  return {manifest:plan.manifest,selection:selection.key,
    expression:'('+Object.keys(inputs).join(',')+')=>{'+lines.join('')+'return '+outputs[0]+';}'};
}
