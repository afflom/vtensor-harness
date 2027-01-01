import test from 'node:test';
import assert from 'node:assert/strict';
import {compileGate,resolve} from '../tools/column-domain/resolve.mjs';
import {decision} from '../tools/joins/promote.mjs';
import result from '../prism/column-domain/selection.json' with {type:'json'};

test('the common proof program finds every unmet endpoint, including a tie without improvement',()=>{
  const {selection}=result;
  const {selected,eligible,missing}=resolve(selection);
  assert.equal(selected,selection.selected);
  assert.equal(eligible,selection.promote);
  assert.equal(missing.length===0,eligible);
  assert.throws(()=>resolve({...selection,promote:!eligible}));
});

test('every relative ordering matches the existing release rule, including after evidence changes',()=>{
  const price=(x,y)=>decision({request:[
    {candidate:false,elapsedMs:2,wallMs:4},
    {candidate:true,elapsedMs:2+x,wallMs:4+y}
  ]});
  const order=[-1,0,1];
  const cases=order.flatMap(x=>order.map(y=>price(x,y)));
  const both=(x,y)=>({one:x.observations,two:y.observations});
  const first=both(cases[0],cases[0]);
  const bind=compileGate(first);
  for(const a of cases)for(const b of cases){
    const sample=both(a,b),observed=bind(sample);
    assert.equal(observed.eligible,a.promote&&b.promote);
    assert.equal(observed.program,compileGate(sample)(sample).program);
    assert.equal(bind(sample).evaluated,0);
  }
  assert.throws(()=>bind({...first,one:first.one.toReversed()}));
  assert.throws(()=>bind({one:first.one}));
  assert.throws(()=>bind({...first,one:first.one.map(x=>({...x,candidate:NaN}))}));
});
