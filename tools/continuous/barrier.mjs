// Exercise the emitted listeners, including the interleavings that cannot be
// forced deterministically by launching a live pair of processes.
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {EventEmitter} from 'node:events';
import {identity} from '../../src/prism/intent.mjs';
import evidence from '../../prism/subwords/result.json' with {type:'json'};

function* shuffles(a,b){
  if(!a.length||!b.length){ yield [...a,...b];return; }
  for(const seq of shuffles(a.slice(1),b))yield [a[0],...seq];
  for(const seq of shuffles(a,b.slice(1)))yield [b[0],...seq];
}
export function proveBarrier(host){
  assert(host.includes("'--log-jsonl'")&&host.includes("stdio:['pipe','pipe','pipe']"));
  const start=host.indexOf('  let layoutWidth, admittedLayout;');
  const end=host.indexOf('  try {\n    const {info,defaults}',start);
  assert(start>0&&end>start);
  const listeners=new Script(host.slice(start,end));
  const {width,compiled,reused,descriptors,us}=evidence.teams.layouts[0];
  const {capacity,graph}=evidence.teams.demands.find(d=>d.graph!==undefined);
  assert([width,compiled,reused,descriptors,us,capacity,graph].every(Number.isSafeInteger));
  const plan='PRISM_PLAN '+[capacity,graph,0,width].join(' ');
  const layout='PRISM_LAYOUT '+[width,compiled,reused,descriptors,us].join(' ');
  const config={socketPath:'test.sock'};
  const record=msg=>['diagnostics',JSON.stringify({type:'log',msg})];
  const listening='listening on unix://'+config.socketPath;
  const diagnostics=[...['model','KV','compute'].map(k=>record('vTensor '+k+' buffer size =')),
    record(layout),record(listening)];
  const control=[['control',plan],['control',layout]];
  function run(events,valid){
    let ready=0,layouts=0;
    const stopped=new AbortController();
    const scope={stopped,config,started:false,Event,previousGraph:0,graphBytes:0,
      graphs:new EventTarget(),listening:new EventTarget(),evidence:new Set(),
      lease:{commit(){}},console:{error(){}},sdk:{providerLayout(){layouts++;}},
      child:{stdin:{destroy(){}},kill(){}},observeMemory(){},projectionStream(){},
      control:new EventEmitter(),diagnostics:new EventEmitter()};
    scope.listening.addEventListener('ready',()=>ready++);
    listeners.runInNewContext(scope);
    for(const [i,[channel,line]] of events.entries()){
      scope[channel].emit('line',line);
      assert.equal(ready,Number(valid&&i===events.length-1));
    }
    assert.equal(layouts,Number(valid));
    assert.equal(stopped.signal.aborted,!valid);
    if(valid)assert.deepEqual([...scope.evidence].sort(),['KV','compute','model']);
  }
  let orders=0;
  for(const events of shuffles(diagnostics,control)){run(events,true);orders++;}
  const faults=[[...diagnostics,control[1]],[...diagnostics,control[0],['control',layout+' extra']],
    [control[0],['diagnostics','{']]];
  for(const events of faults)run(events,false);
  return {host:identity(host),orders,rejected:faults.length};
}
