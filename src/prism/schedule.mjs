// Durations are measured in microseconds. The Console join accepts signed
// i32 limbs. Compare the most significant unequal limbs of exact JS counters.
import {bindLifecycle} from './execution.mjs';
import evidence from '../../prism/fulfillment.json' with {type:'json'};
export const fulfillment=bindLifecycle(evidence);
const join=fulfillment.guest.kappa_eval;
const radix=2**(Int32Array.BYTES_PER_ELEMENT*8-1);
function time(n) {
  if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid schedule quantity');
  return n;
}
function latest(a,b) {
  const highA=Math.floor(a/radix),highB=Math.floor(b/radix);
  if(highA!==highB)return join(highA,highB)===highA?a:b;
  return highA*radix+join(a%radix,b%radix);
}

// A plan discloses one priority order per resource via the order of its
// tasks. Different orders are different plans. Graph edges are mandatory,
// including verification tasks, even if absent from the resource queues.
export function timeline(intent,{tasks,resources,reservations}) {
  if(!Array.isArray(tasks)||!Array.isArray(reservations)||!resources)throw Error('Incomplete schedule');
  const nodes=new Map(),tail=new Map(),operations=new Map(),work=new Map();
  let volume=0,total=0;
  for(const {id,requires,lanes,kind,micros,computation,transportBytes} of tasks) {
    if(!id||typeof id!=='string'||nodes.has(id)||!kind||typeof kind!=='string'||
       !Array.isArray(lanes)||!lanes.length||!Array.isArray(requires)||
       new Set(lanes).size!==lanes.length)throw Error('Invalid schedule task');
    const n={id,requires:new Set(requires),micros:time(micros),start:0,next:[]};
    nodes.set(id,n);
    total=time(total+micros);
    work.set(kind,time((work.get(kind)??0)+micros));
    volume=time(volume+time(transportBytes));
    for (const lane of lanes) {
      if (typeof lane!=='string'||!Object.hasOwn(resources,lane))throw Error('Undisclosed resource');
      n.start=latest(n.start,time(resources[lane]));
      if(tail.has(lane))n.requires.add(tail.get(lane));
      tail.set(lane,id);
    }
    if(computation!==undefined) {
      if(operations.has(computation))throw Error('Duplicate scheduled computation');
      operations.set(computation,n);
    }
  }
  if(operations.size!==intent.steps.length)throw Error('Incomplete schedule');
  for(const op of intent.steps) {
    const node=operations.get(op.key);
    if(!node)throw Error('Missing scheduled computation');
    for(const key of op.operands)if(operations.has(key))node.requires.add(operations.get(key).id);
  }
  const ready=[];
  for(const n of nodes.values()) {
    if(!n.requires.size)ready.push(n);
    for(const name of n.requires){
      if(!nodes.has(name))throw Error('Unknown dependency');
      nodes.get(name).next.push(n);
    }
  }
  let micros=0;
  const spans=[];
  for(const n of ready) {
    n.finish=time(n.start+n.micros);
    micros=latest(micros,n.finish);
    spans.push(Object.freeze({id:n.id,start:n.start,finish:n.finish}));
    for(const successor of n.next) {
      successor.start=latest(successor.start,n.finish);
      successor.requires.delete(n.id);
      if(!successor.requires.size)ready.push(successor);
    }
  }
  if(spans.length!==nodes.size)throw Error('Cyclic schedule');
  const events=[];
  for(const {from,through,bytes} of reservations) {
    const start=nodes.get(from)?.start,end=nodes.get(through)?.finish;
    if(start===undefined||end===undefined||end<start)throw Error('Invalid storage lifetime');
    if(end>start)events.push([start,time(bytes)],[end,-bytes]);
  }
  let live=0,peak=0;
  for(const [,change] of events.sort(([a,x],[b,y])=>a-b||x-y)){
    live=time(live+change);
    peak=Math.max(peak,live);
  }
  return Object.freeze({micros,workMicros:total,work:Object.freeze(Object.fromEntries(work)),
    transportBytes:volume,peakBytes:peak,spans:Object.freeze(spans)});
}
