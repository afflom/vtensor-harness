// Wire obligations for the modern MMIO block capability. These are
// admission constraints, not an execution order. Operations which touch
// independent fields need no ordering edge between them.
import assert from 'node:assert/strict';
import {closure} from './observations.mjs';
const equal=assert.deepEqual;
const keys=(object,names)=>equal(Object.keys(object).sort(),[...names].sort());

function validateWire(t) {
  const {transactions,negotiation,split,roles,tables,...wire}=t;
  // OASIS Virtio 1.2 §§2.1, 2.7, 4.2 and 5.2. An offset being aligned
  // and unused by another field does not make it an authorized register.
  equal(wire,{
    standard:'OASIS Virtio 1.2',wire:'virtio-mmio-v2',magic:0x74726976,device:2,version:2,sector:512,
    registers:{magic:0,version:4,device:8,offered:0x10,offerPage:0x14,accepted:0x20,
      acceptPage:0x24,select:0x30,maximum:0x34,size:0x38,ready:0x44,notify:0x50,
      interrupt:0x60,ack:0x64,status:0x70,descriptor:0x80,available:0x90,used:0xa0,
      generation:0xfc,capacity:0x100,segment:0x108},
    states:[['reset',0],['acknowledge',1],['driver',2],['features',8],['active',4]],
    features:{sizeMax:1,readOnly:5,modern:32},queue:0,
    transfer:[['header','send'],['payload','direction'],['status','receive']],
    flags:{next:1,write:2},events:{completed:1,changed:2},commands:{read:0,write:1},
    results:{pending:255,success:0}
  },'unadmitted block transport');
  equal(roles,['weights','context']);
  equal(Object.fromEntries(tables),{descriptor:'desc',available:'avail',used:'used'});
  equal(tables.length,Object.keys(Object.fromEntries(tables)).length);
  equal(split,{index:'u16',descriptor:['u64','u32','u16','u16'],available:['u16',2,1],
    used:['u32',1,2],order:'powerOfTwo',occupancy:'whole chains',counter:'wrapping'});
  equal(negotiation,{modern:'required',readOnly:'storageRight',sizeMax:'advertised'});
}

// Each assertion constrains a producer/consumer relationship. Independent
// grants may add ordering constraints, e.g. a bus can serialize table writes.
function requirements(t) {
  const tables=t.tables.map(([name])=>'published.'+name);
  const id=t.states.map(([name])=>'status.'+name);
  return {
    probe:['candidate',['identity.magic','identity.version','identity.device','selected.readOnly',
      'matches.readOnly','stable.capacity','matches.extent','observed.bytes']],
    activate:['exclusive',
      [id[0],'observed.reset',id[1],id[2],'indexed.banks',id[3],'observed.features'],
      ['observed.features','stable.limits','matches.capacity','published.ready'],
      ['observed.features','selected.queue','observed.free','observed.maximum','bound.slots',
        'allocated.ring','published.size'],
      ...tables.map(name=>['published.size',name,'visible.tables']),
      ['visible.tables','published.ready','bound.signal',id[4],'granted.device']],
    banks:['featurePage',['selected.offer','observed.offer','bound.bits','matches.offer',
      'selected.accept','accepted.bits']],
    withdraw:['drained',['selected.queue','published.stopped','observed.stopped','visible.release']],
    submit:['borrow',['bound.batch','indexed.chains','bound.consumer','advanced.producer',
      'visible.descriptors','published.producer','visible.producer','notified.queue',
      'until.drained','visible.results']],
    chains:['ordinal',['resolved.span','bounded.payload','aligned.payload','addresses.chain'],
      ['resolved.span','bound.head','encoded.header','addresses.chain'],
      ['bound.head','pending.status','addresses.chain','published.head'],
      ['bound.head','expected.length','addresses.chain']],
    drained:['outstanding',['observed.signal','visible.cursor','observed.cursor','bounded.cursor',
      'visible.entries','until.caughtUp']],
    caughtUp:['completed',['bound.slot','observed.head','bounded.head','resolved.request','outstanding.request'],
      ...['observed.success','observed.length'].map(name=>['outstanding.request',name,'retired.request']),
      ['retired.request','advanced.consumer']]
  };
}

export function transactions(t) {
  validateWire(t);
  const rules=requirements(t);
  keys(t.transactions,Object.keys(rules));
  const plans={};
  for(const [scope,[owner,...chains]] of Object.entries(rules)) {
    const request=t.transactions[scope];
    keys(request,['owner','facts','result']);
    const {facts,result}=request;
    equal(request.owner,owner,'unowned transport observation');
    keys(facts,new Set(chains.flat()));
    const order=closure(facts,result,x=>x);
    equal(order.length,Object.keys(facts).length,'unconsumed transport fact');
    const previous=new Map(order.map(v=>[v.id,v.before]));
    for(const chain of chains)for(let i=1;i<chain.length;i++){
      assert.ok(previous.get(chain[i]).has(chain[i-1]),'missing transport dependency '+chain[i-1]);
    }
    plans[scope]=order.map(v=>v.name);
  }
  return plans;
}
