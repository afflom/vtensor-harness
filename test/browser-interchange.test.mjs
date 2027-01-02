import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {schedule,lower} from '../tools/interchange/lower.mjs';
import {interchange} from '../prism/obligations/interchange.mjs';
import emission from '../prism/linear-use/emission.json' with {type:'json'};
import prior from '../prism/linear-use/projection.json' with {type:'json'};

const dir='prism/interchange',read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'));
test('private sums and immutable coefficient cuts respond to geometry',()=>{
  const {plan,proof,parent}=schedule(emission);
  for(const carry of [plan.layout.carry,plan.layout.carry+1]){
    const region=interchange(parent,proof,{...plan.layout,carry});
    for(const [i] of plan.prices.entries()){
      const n=i+1;
      const {stream,resident,streamed}=region.price(n);
      assert.equal(resident,proof.groups*plan.layout.coefficient*plan.layout.vector);
      assert.equal(streamed,(plan.layout.coefficient+n*carry)*plan.layout.vector);
      assert.equal(stream,streamed<resident);
    }
    for(const n of [0,NaN,-1,1.5,Number.MAX_SAFE_INTEGER])assert.throws(()=>region.price(n));
  }
  const tie=plan.prices[plan.capacity];
  assert.equal(tie.resident,tie.streamed);
  assert(!tie.stream);
  assert(plan.prices[plan.capacity-1].stream);
});
test('a changed integer law, order, axis or numerical source cannot inherit a shared lease',()=>{
  const {parent,proof,plan}=schedule(emission);
  for(const change of [
    p=>p.order.reverse(),p=>p.integer='other',p=>p.lifetime.view.uses[0].over.length=0,
    p=>p.lifetime.view.axes.push(...proof.independent)
  ]){
    const changed=structuredClone(parent);change(changed);
    assert.throws(()=>interchange(changed,proof,plan.layout));
  }
  const changed=structuredClone(prior);
  changed.plan.placement.width++;
  assert.throws(()=>lower(emission,changed));
  assert.throws(()=>lower(emission,prior,'different'));
});
test('linked counters cover every width and reject an extra copy or a changed score',async()=>{
  const {linked,witness}=await import('../tools/interchange/linked.mjs');
  const sites=linked(dir),rows=read('rows'),control=read('witness'),target=read('target-witness');
  const check=()=>witness(rows,control,target,sites);
  assert.deepEqual(check(),read('selection').oracle);
  for(const n of [1,sites.capacity,sites.capacity+1,prior.plan.placement.width+1]){
    const row=target.observations.find(r=>r.columns===n);
    assert(row);
    assert.equal(row.bytes===0,n<=sites.capacity);
    row.bytes+=sites.unit;
    assert.throws(check);
    row.bytes-=sites.unit;
  }
  target.observations[0].digest='wrong';
  assert.throws(check);
});
test('reported multi-column work charges one preparation and all independent products',async()=>{
  const {activity}=await import('../tools/interchange/verify.mjs');
  const {sites}=read('selection');
  const bin=columns=>({columns,coefficients:sites.lanes,products:sites.lanes*columns});
  const {stream,wide}=activity({stream:[bin(sites.capacity)],wide:[bin(sites.capacity+1)]},sites);
  assert.equal(stream.avoided,sites.unit);
  assert.equal(stream.streamedProducts,sites.capacity*sites.lanes);
  assert.equal(wide.copyBytes,sites.unit);
  assert.equal(wide.avoided,0);
  assert.throws(()=>activity({bad:[{...bin(2),products:sites.lanes}]},sites));
});
test('Prism binds the schedule, numerical results, measurements and release decision',async()=>{
  const {report}=await import('../tools/interchange/report.mjs');
  assert.equal(report(dir),readFileSync(dir+'/README.md','utf8'));
});
