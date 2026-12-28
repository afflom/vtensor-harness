import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {identity} from '../src/prism/intent.mjs';
import planeSources from '../prism/planes-runtime.json' with {type:'json'};
const runtime=identity(planeSources);
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {residency} from '../src/prism/residency.mjs';
import {planeDomain,planePlan,planeProvider} from '../src/prism/planes.mjs';
import {planeKey,applyPlanes} from '../src/prism/plane-kernel.mjs';
import {lowerPlanes,rotation} from '../tools/derive-planes.mjs';
import {planeCases} from '../tools/plane-vectors.mjs';
import {comparePlanes} from '../tools/compare-planes.mjs';
import baseline from '../prism/equations-trunk.json' with {type:'json'};
import original from '../prism/equations-layers.json' with {type:'json'};
import guest from '../prism/planes-trunk.json' with {type:'json'};
import pair from '../prism/planes-layers.json' with {type:'json'};
const current=planeSources;
import previous from '../prism/row-runtime.json' with {type:'json'};
import prior from '../prism/row-prompt.json' with {type:'json'};
import now from '../prism/prompt-demand.json' with {type:'json'};

test('one indexed definition binds both output coordinates on every compiled target',()=>{
  const {js,rust,key}=lowerPlanes();
  assert.equal(js,readFileSync('src/prism/plane-kernel.mjs','utf8'));
  assert.equal(rust,readFileSync('prism/products/planes.rs','utf8'));
  assert.equal(planeKey,key);
  assert.notEqual(key,lowerPlanes(rotation.toReversed()).key);
  assert.throws(()=>lowerPlanes([rotation[0]]),/two results/);
  assert.throws(()=>lowerPlanes([['add32','x','c'],rotation[1]]),/Invalid/);
  for(const {input,expected,weights,width} of planeCases()){
    const result=applyPlanes(input,width,weights,new Float32Array(input.length));
    assert.deepEqual(new Uint32Array(result.buffer),new Uint32Array(expected.buffer));
  }
  const data=new Float32Array(6);
  assert.throws(()=>applyPlanes(data.subarray(0,4),4,Float32Array.of(1,0),data.subarray(2)),/Overlapping/);
});

test('demand spans layers and ignores physical stride without conflating phase laws, offsets or bases',()=>{
  const config={theta:2,d:2,width:4,idx:2,pool:2,rotary:2};
  const direct=planeDomain('rotary',{},config);
  const wider=planeDomain('rotary',{width:'width'},config);
  assert.equal(direct.key,wider.key);
  assert.notEqual(planeDomain('rotary',{},{...config,theta:3}).key,direct.key);
  assert.notEqual(planeDomain('spectrum',{},config,nonlinearLaws.spectrum).key,direct.key);
  assert.notEqual(planeDomain('poolKeys',{},config).key,direct.key);
  assert.throws(()=>planeDomain('rotary',{},{...config,d:3}),/geometry/);
  const chain={order:[[0,{plane:direct}],[1,{}],[2,{plane:wider}]]};
  const orders=planePlan([chain,chain]);
  assert.deepEqual([...orders[0]],[[2,1],[0,2]]);
  assert.deepEqual([...orders[1]],[[0,2]]);
  const x=Float32Array.of(1,-2,3,4);
  const pool=residency(2*Float32Array.BYTES_PER_ELEMENT);
  const provider=planeProvider(pool);
  const first=provider.execute({position:2,plane:direct,nextPlane:2},x);
  const next=provider.execute({position:2,plane:wider,nextPlane:1},x);
  assert.deepEqual(next.subarray(0,2),first.subarray(0,2));
  assert.deepEqual(next.subarray(2),x.subarray(2));
  assert.equal(provider.stats().hits,1);
  assert.throws(()=>provider.execute({position:3,plane:direct},x),/Stale/);
  const competing=pool.claim(2*Float32Array.BYTES_PER_ELEMENT,()=>({restore:0,write:0}),()=>{});
  assert.equal(provider.stats().displaced,1);
  pool.unpin(competing);pool.release(competing);
  assert.deepEqual(provider.execute({position:2,plane:direct},x),first);
  assert.equal(provider.stats().builds,2);
  assert.equal(pool.stats().poolLiveBytes,0);
  const advanced=planeDomain('spectrum',{},config,nonlinearLaws.spectrum);
  assert.throws(()=>provider.execute({position:2,plane:advanced,kernels:{phase(){throw Error('Interrupted');}}},x),/Interrupted/);
  assert.equal(pool.stats().poolLiveBytes,0);
  provider.execute({position:2,plane:direct,nextPlane:1},x);
  provider.end();
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('independent layer observations, every score and the fresh prompt survive a new runtime',()=>{
  assert.equal(identity(current),runtime);
  assert.notEqual(runtime,identity(previous));
  assert.equal(identity(previous),prior.runtime);
  assert.equal(runtime,now.runtime);
  const changes=[...new Set([...Object.keys(current),...Object.keys(previous)])]
    .filter(k=>previous[k]!==current[k]).sort();
  assert.deepEqual(changes,['activation-graph','plane-kernel','planes','rank-kernel','selection','transition'].map(s=>'src/prism/'+s+'.mjs'));
  comparePlanes(guest,baseline);
  comparePlanes(pair,original);
  assert.equal(pair.activation,guest.activation);
  assert.notEqual(pair.activation,baseline.activation);
  assert.equal(guest.stats.phase,guest.steps.length);
  assert.ok(guest.stats.phase<baseline.stats.spectrum);
  for(const name of ['binding','activation','reference','prompt','question','wasm'])
    assert.deepEqual(now[name],prior[name]);
  const shape=record=>record.samples.map(s=>[s.prefix,s.observed,s.boundaries.map(b=>
    [b.name,b.position,b.token,b.words,b.scores,b.successor,b.products,b.undemanded,b.prefixPositions])]);
  assert.deepEqual(shape(now),shape(prior));
});
