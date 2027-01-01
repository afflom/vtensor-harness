// The host observes five causal boundaries and a boolean disposition.
// Each binding is an ordered path in the admitted UML transition system.
// Verify the entire cycle before lowering any path to SDK events.
import assert from 'node:assert/strict';

// A finite partial function has a total physical encoding. The extra
// coordinate is the refusal, so it can never alias a successful value.
// Indices have the provider word ABI. The immutable carrier is the
// smallest unsigned Rust integer that holds the whole result alphabet.
export function finiteFunction(symbol,shape,extent,values){
  assert.match(symbol,/^[a-z][a-z0-9_]*$/);
  assert.ok(Array.isArray(shape)&&shape.length&&shape.every(n=>Number.isSafeInteger(n)&&n>0));
  assert.ok(Number.isSafeInteger(extent)&&extent>0);
  const carrier=[Uint8Array,Uint16Array,Uint32Array,BigUint64Array].find(C=>
    BigInt(extent)<(1n<<BigInt(C.BYTES_PER_ELEMENT*8)));
  const type='u'+carrier.BYTES_PER_ELEMENT*8;
  function encode(level,x){
    if(level===shape.length){
      assert.ok(Number.isSafeInteger(x)&&x>=-1&&x<extent,'invalid result');
      return x===-1?extent:x;
    }
    assert.ok(Array.isArray(x)&&x.length===shape[level],'incomplete finite relation');
    return Array.from(x,v=>encode(level+1,v));
  }
  const indices=shape.map((_,i)=>'i'+i);
  const table=shape.reduceRight((t,n)=>'['+t+';'+n+']',type);
  const args=indices.map(i=>i+':usize').join(',');
  const reads=indices.slice(1).map(i=>'.and_then(|v|v.get('+i+'))').join('');
  return [
    '#[inline(never)]','#[no_mangle]',
    'pub extern "C" fn '+symbol+'('+args+')->usize{',
    'static DOMAIN:'+table+'='+JSON.stringify(encode(0,values))+';',
    'match DOMAIN.get(i0)'+reads+'{Some(&v)=>v as usize,None=>'+extent+'}',
    '}'
  ].join('\n');
}

export function protocol({execution:{protocol:p},initial,cells,events,states}) {
  const roles=['activate','open','begin_work','confirm_work','shutdown'];
  assert.deepEqual(Object.keys(p).sort(),[...roles,'outcomes'].sort(),'incomplete protocol');
  const variants=events.map(x=>x[0].toUpperCase()+x.slice(1));
  for(const id of [...states,...variants])assert.match(id,/^[A-Za-z][A-Za-z0-9_]*$/);
  assert.equal(new Set(variants).size,events.length);
  const used=new Set();
  function path(from,actions) {
    assert.ok(Array.isArray(actions)&&actions.length,'empty path');
    let index=states.indexOf(from);
    const steps=[];
    for(const event of actions) {
      const i=events.indexOf(event);
      assert.ok(index>=0&&i>=0&&cells[index][i]>=0,'refused protocol edge');
      const edge=index+':'+i;
      assert.ok(!used.has(edge),'ambiguous protocol edge');
      used.add(edge);
      index=cells[index][i];
      steps.push('Event::'+variants[i]);
    }
    return {end:states[index],steps};
  }
  function body(steps) {
    return steps.map(s=>'*self=resolve(*self,'+s+').expect("refused transition");').join('\n');
  }
  const output=['use crate::lifecycle::{State,Event};',
    'const _:()={',
    ...[states,variants].flatMap((names,k)=>names.map((name,i)=>
      'assert!('+['State','Event'][k]+'::'+name+' as usize=='+i+');')),
    '};',
    finiteFunction('prism_transition',[states.length,events.length],states.length,cells),
    'fn resolve(state:State,event:Event)->Option<State>{',
    'const STATES:[State;'+states.length+']=['+states.map(s=>'State::'+s).join(',')+'];',
    'STATES.get(prism_transition(state as usize,event as usize)).copied()',
    '}','impl State {'];
  function method(name,from) {
    const {steps,end}=path(from,p[name]);
    output.push('pub fn '+name+'(&mut self){',body(steps),'}');
    return end;
  }
  const ready=method('activate',initial),active=method('open',ready),running=method('begin_work',active);
  assert.equal(new Set([initial,ready,active,running]).size,4,'aliased phases');
  assert.equal(method('confirm_work',running),active,'work does not return to owner');
  assert.equal(method('shutdown',ready),initial,'nonterminal shutdown');

  const required=new Set([active+':true',active+':false',running+':false']);
  output.push('pub fn settle(&mut self,ok:bool)->Event {match (*self,ok){');
  // Different outcomes may join the same suffix. Only the choice at the
  // first edge must distinguish successful completion from cancellation.
  const distinct=new Set(),prefixes=new Set(used);
  for(const row of p.outcomes) {
    assert.ok(Array.isArray(row)&&row.length===3,'invalid disposition');
    const [from,success,actions]=row;
    assert.ok(typeof success==='boolean' && required.delete(from+':'+success),'invalid settlement owner');
    used.clear();
    for(const edge of prefixes)used.add(edge);
    const {steps,end}=path(from,actions);
    assert.equal(end,ready,'unsettled disposition');
    const first=from+':'+steps[0];
    assert.ok(!distinct.has(first),'indistinguishable outcomes');
    distinct.add(first);
    output.push('(State::'+from+','+success+')=>{',body(steps),steps[0]+'},');
  }
  assert.equal(required.size,0,'missing disposition');
  output.push('_=>panic!("invalid settlement owner"),','}}','}');
  return output.join('\n')+'\n';
}
