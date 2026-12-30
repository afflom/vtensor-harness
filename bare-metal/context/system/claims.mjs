// Linear effects. A rule consumes exactly the evidence produced by its
// predecessor. Only the controller can turn a cleared source into an EOI.
// No model text is interpolated as a Rust identifier or expression.
import assert from 'node:assert/strict';

export function claims({claims:c,transport:t}) {
  const {interrupt,ack}=t.registers;
  const {completed,changed}=t.events;
  // Virtio 1.2 §4.2.2, modern MMIO, used-buffer notification.
  assert.deepEqual([t.wire,interrupt,ack,completed,changed],['virtio-mmio-v2',0x60,0x64,1,2]);
  assert.deepEqual(Object.keys(c).sort(),['cases','ownership','publish','until']);
  assert.equal(c.ownership,'exclusive discovered ordinal');
  assert.equal(c.until,'requested line retired');
  const laws={
    primary:['request','owner','assert!(crate::team::owner());'],
    discover:['owner','port','let (rank,base,mode)=lookup(line);'],
    bind:['port','matched','assert_eq!((base,mode),(address,trigger));'],
    acquire:['matched','exclusive','reserve(rank);'],
    enable:['exclusive','enabled','arm(line,mode);'],
    barrier:['enabled','visible','unsafe {platform::prism_publish()};'],
    grant:['visible','grant','Grant{line,address}'],
    local:['same signal','clear',''],
    deny:['other signal','refused','panic!("unexpected private signal")'],
    bound:['same device','source','let base=wanted.address;'],
    resolve:['other device','indexed','let (rank,base,_)=lookup(line);'],
    owned:['indexed','source','assert!(active(rank),"unowned interrupt");'],
    status:['source','reason','let reason=get(base+'+interrupt+') & '+(completed|changed)+'u32;'],
    validate:['reason','completion','assert_eq!(reason & !'+completed+'u32,0,"block configuration changed");'],
    acknowledge:['completion','clear','put(base+'+ack+',reason);'],
    retire:['clear','retired','unsafe {platform::prism_complete(pending)};'],
    satisfy:['retired','settled','true'],
    resume:['retired','pending','false']
  };
  function lower(type,operations,goal) {
    assert.ok(Array.isArray(operations));
    const code=[];
    for(const op of operations) {
      assert.ok(typeof op==='string'&&Object.hasOwn(laws,op),'unknown ownership effect');
      const [input,output,expression]=laws[op];
      assert.equal(type,input,'invalid ownership dependency at '+op);
      type=output;
      code.push(expression);
    }
    assert.equal(type,goal,'unresolved interrupt observation');
    return code.join('\n');
  }
  const publish=lower('request',c.publish,'grant');
  // Cartesian partition of a claim by identity and by physical source.
  const arms=[];
  for(const same of [false,true])for(const signal of [false,true]){
    const domain=(same?'same':'other')+' '+(signal?'signal':'device');
    assert.ok(Object.hasOwn(c.cases,domain),'uncovered interrupt source');
    const body=lower(domain,c.cases[domain],same?'settled':signal?'refused':'pending');
    arms.push('('+same+','+signal+')=>{'+body+'}');
  }
  assert.equal(arms.length,Object.keys(c.cases).length);
  return [
    '#[allow(unused_macros)] macro_rules! interrupt_domain {()=>{',
    '#[allow(dead_code)] mod domain {use super::*;',
    'pub struct Grant{line:u32,address:usize}',
    'pub fn worker()->Grant{Grant{line:DOORBELL,address:0}}',
    'pub fn route(address:usize,line:u32,trigger:usize)->Grant{',publish,'}',
    'pub fn observe(wanted:&Grant)->bool{',
    'let pending=unsafe{platform::prism_claim()};',
    'let line=u32::try_from(pending).unwrap();',
    'match (line==wanted.line,line<platform::PRIVATE){',arms.join(','),
    '}}',
    'pub fn wait(wanted:&Grant){while !observe(wanted){}}',
    'pub fn park(){wait(&worker())}',
    '}};}',
    '#[allow(unused_imports)] pub(crate) use interrupt_domain;'
  ].join('\n');
}
