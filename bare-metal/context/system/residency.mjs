// The store vocabulary describes representations, field types and primitive
// target operations. Demand, order and authority belong to the admitted graph.
import assert from 'node:assert/strict';
import {regions} from './regions.mjs';
export const unit='.local/system/residency.rs', adapter='src/reuse.rs';
const abi={
  owners:['store','owners','field','inputs'],
  index:['store','index','field','operators'],
  shared:['store','extent','field','shared_bytes'],
  charge:['store','extent','field','charged'],
  epoch:['store','epoch','field','epoch'],
  address:['operator','address','borrow','&'],
  count:['owners','extent','method','len'],
  registered:['index address','flag','method','contains_key'],
  find:['owners key','optional:owner','method','get'],
  some:['optional:owner test','flag','method','is_some_and'],
  predicate:['owner','test','lambda','flag',{}],
  members:['owner','members','field','results'],
  known:['members address','flag','method','contains_key'],
  lookup:['owners key','optional:owner','method','get_mut'],
  present:['optional:owner','owner','propagate'],
  seek:['members address','optional:item','method','get_mut'],
  found:['optional:item','item','propagate'],
  uses:['item','uses','field','uses'],
  last:['item','epoch','field','last'],
  nextUse:['uses uses','uses','method','saturating_add'],
  visit:['uses uses','effect','assign','='],
  touch:['epoch epoch','effect','assign','='],
  payload:['item','payload','field','output'],
  reference:['payload','borrowed','borrow','&'],
  load:['borrowed','value','call','T::load'],
  deliver:['value','optional:value','call','Some'],
  // Physical layouts are provided by the linked target.
  keyExtent:['key','extent','method','bytes'],
  valueExtent:['value','extent','method','bytes'],
  allocation:['extent','grant','call','crate::platform::charge'],
  required:['grant','extent','method','unwrap'],
  vector:['','extent','call','size_of::<Vec<f32>>'],
  word:['','extent','call','size_of::<usize>'],
  ownerLayout:['','extent','call','size_of::<Input>'],
  keyLayout:['','extent','call','size_of::<Key>'],
  itemLayout:['','extent','call','size_of::<Product>'],
  opLayout:['','extent','call','size_of::<Operator>'],
  counters:['','extent','literal','2'],
  multiply:['extent extent','extent','binary','*'],
  plus:['extent extent','extent','binary','+'],
  less:['extent extent','extent','binary','-'],
  free:['extent extent','extent','method','saturating_sub'],
  exceeds:['extent extent','flag','binary','>'],
  fits:['extent extent','flag','binary','<='],
  keyCharge:['key','extent','call','Self::input_charge'],
  outputCharge:['value','extent','call','Self::result_charge'],
  clone:['key','owned','method','clone'],
  entry:['owners owned','entry','method','entry'],
  snapshot:['entry','status','borrow','&'],
  status:['','status','sum',{empty:['Entry::Vacant','vacancy'],full:['Entry::Occupied','occupied']}],
  current:['occupied','owner','method','get'],
  unique:['flag','effect','check','duplicate result'],
  not:['flag','flag','not'],
  either:['flag flag','flag','binary','||'],
  price:['tariff extent ticks','flag','invoke'],
  yes:['','flag','literal','true'],
  no:['','flag','literal','false'],
  zero:['','extent','literal','0'],
  initial:['','uses','literal','1'],
  empty:['','members','call','BTreeMap::new'],
  owner:['extent members','owner','record','Input',['bytes','results']],
  create:['','builder','lambda','owner',{}],
  acquire:['entry builder','owner','method','or_insert_with'],
  encode:['value operator','payload','method','store'],
  item:['payload ticks extent epoch uses','item','record','Product',['output','cost','bytes','last','uses']],
  publish:['members operator item','effect','method','insert'],
  slot:['index operator','slot','method','entry'],
  ensure:['slot','counter','method','or_default'],
  deref:['counter','extent','borrow','*'],
  increment:['extent extent','effect','assign','+='],
  unit:['','extent','literal','1'],
  advance:['epoch extent','epoch','member','checked_add'],
  clear:['owners','effect','method','clear'],
  reset:['index','effect','method','clear'],
  assign:['extent extent','effect','assign','='],
  list:['','list','call','Vec::new'],
  inputs:['owners','each:key,owner','borrow','&'],
  results:['members','each:&operator,item','borrow','&'],
  backing:['owner','extent','field','bytes'],
  length:['members','extent','method','len'],
  split:['extent extent','extent','method','div_ceil'],
  cost:['item','ticks','field','cost'],
  stored:['item','extent','field','bytes'],
  ticks:['ticks','duration','call','u128::from'],
  frequency:['uses','frequency','cast','u128'],
  benefit:['duration frequency','benefit','binary','*'],
  size:['extent','size','cast','u128'],
  distance:['epoch epoch','distance','binary','-'],
  span:['distance','span','cast','u128'],
  group:['extent','extent','group'],
  interval:['distance','distance','group'],
  rent:['size span','rent','binary','*'],
  scale:['','extent','literal','usize::MAX'],
  scaled:['benefit size','scaled','method','saturating_mul'],
  ratio:['scaled rent','priority','binary','/'],
  ordinal:['list','ordinal','method','len'],
  tuple:['priority epoch ordinal operator owned','rank','tuple'],
  minimum:['rank','reverse','call','Reverse'],
  append:['list reverse','effect','method','push',null,[0]],
  order:['list','queue','call','BinaryHeap::from'],
  queue:['','queue','queue','Reverse',['priority','epoch','ordinal','operator','owned']],
  borrow:['owned','key','borrow','&'],
  expectOwner:['owners key','owner','member','get_mut'],
  remove:['members address','item','member','remove'],
  debit:['extent extent','effect','assign','-='],
  vacant:['members','flag','method','is_empty'],
  retire:['owners key','effect','method','remove'],
  ownersLeft:['index address','counter','member','get_mut'],
  forget:['index address','effect','method','remove']
};
const methods={
  contains:['pub fn contains(&self,base:Operator)->bool',{self:'store',base:'operator'},'flag'],
  inventory:['pub fn inventory(&self)->(usize,usize)',{self:'store'},'extent extent'],
  ready:['pub fn ready(&self,base:Operator,key:&Key)->bool',{self:'store',base:'operator',key:'key'},'flag'],
  get:['pub fn get<T:Value>(&mut self,base:Operator,x:&Key)->Option<T>',{self:'store',base:'operator',x:'key'},'optional:value'],
  input_charge:['fn input_charge(x:&Key)->usize',{x:'key'},'extent'],
  result_charge:['fn result_charge(y:&impl Value)->usize',{y:'value'},'extent'],
  retain:['pub fn retain(&mut self,base:Operator,x:&Key,y:&impl Value,cost:u64,budget:usize,worth:impl FnOnce(usize,u64)->bool)->bool',
    {self:'store',base:'operator',x:'key',y:'value',cost:'ticks',budget:'extent',worth:'tariff'},'flag'],
  settle:['pub fn settle(&mut self,capacity:usize)',{self:'store',capacity:'extent'},'effect']
};

export function compile(domain,kappa){
  const {graphs,authority,...rest}=domain;
  assert.deepEqual(rest,{});
  assert.deepEqual(Object.keys(graphs).sort(),Object.keys(methods).sort());
  // The provider's ledger protocol constrains effects independently
  // of the graph's expression and scheduling choices.
  assert.deepEqual(authority,{
    get:{visit:['held','visited'],touch:['visited','touched'],deliver:['touched','held']},
    retain:{acquire:['held','owner'],publish:['owner','published'],increment:['published','published'],
      yes:['published','held'],no:['held','held']},
    settle:{remove:['held','held'],retire:['held','held'],forget:['held','held']}
  });
  const proof=[],lines=['impl Products {'];
  for(const [name,[signature,params,result]] of Object.entries(methods)){
    const {source,trace,events}=regions(graphs[name],params,result,abi,authority[name]??{},'held','held',true);
    lines.push('    '+signature+'{');
    if(trace.some(([op])=>op==='snapshot'))lines.push('        use alloc::collections::btree_map::Entry;');
    lines.push(source,'    }');
    proof.push([name,trace,events]);
  }
  const source=[...lines,'}',''].join('\n');
  return {source,proof,resolution:kappa(Buffer.from(JSON.stringify([proof,source])))};
}

// Establish the prior lexical projection, including method boundaries.
// Only spacing, line comments and trailing separators are ignored.
function tokens(text){
  const rx=/\s+|\/\/[^\n]*|"[^"\n]*"|[A-Za-z_]\w*|[0-9]+|::|->|=>|&&|\|\||\+=|-=|==|<=|[(){}.,:;<>|&*!=+\[\]\/?-]/y;
  const list=[];
  for(let at=0;at<text.length;){
    rx.lastIndex=at;
    const token=rx.exec(text)?.[0];
    assert.ok(token,'unresolved store token at '+at);
    if(!/^\s|^\/\//.test(token))list.push(token);
    at=rx.lastIndex;
  }
  return list.filter((x,i)=>x!==','||!['}',')'].includes(list[i+1]));
}
export function reconcile(old,physical,generated){
  const marker='impl Products {';
  const parts=old.split(marker);
  assert.equal(parts.length,2);
  assert.equal(physical,parts[0]+'include!("../'+unit+'");\n','changed store adapter');
  const expected=tokens(marker+parts[1]),actual=tokens(generated);
  const i=actual.findIndex((x,i)=>x!==expected[i]);
  assert.ok(i===-1&&expected.length===actual.length,
    'unverified store substitution at '+i+': '+expected.slice(i,i+10)+' versus '+actual.slice(i,i+10));
  return actual.length;
}
