// The store vocabulary describes representations, field types and primitive
// target operations. Demand, order and authority belong to the admitted graph.
import assert from 'node:assert/strict';
import {comparison} from './rational.mjs';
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
  values:['index','counts','method','values'],
  total:['counts','extent','method','sum'],
  list:['extent','list','call','Vec::with_capacity'],
  inputs:['owners','each:key,owner','borrow','&'],
  results:['members','each:address,item','borrow','&'],
  backing:['owner','extent','field','bytes'],
  length:['members','extent','method','len'],
  cost:['item','ticks','field','cost'],
  stored:['item','extent','field','bytes'],
  distance:['epoch epoch','distance','binary','-'],
  interval:['distance','distance','group'],
  ordinal:['list','ordinal','method','len'],
  tuple:['item owner ordinal address key','rank','tuple'],
  append:['list rank','effect','method','push',null,[0]],
  compare:['row row epoch','ordering','call','Self::compare'],
  ordering:['row row','comparator','lambda','ordering',{}],
  update:['extent extent','effect','assign','=',null,[0]],
  group:['extent','extent','group'],
  lower:['extent extent','extent','method','min'],
  ceiling:['extent extent','extent','method','div_ceil'],
  cardinality:['list','extent','method','len'],
  partition:['list extent comparator','effect','method','select_nth_unstable_by',null,[0]],
  truncate:['list extent','effect','method','truncate',null,[0]],
  sort:['list comparator','effect','method','sort_unstable_by',null,[0]],
  consume:['list','rows','method','into_iter'],
  dereference:['address','operator','borrow','*'],
  identity:['operator owned','coordinate','tuple'],
  coordinates:['item owner ordinal address key','projection','lambda','coordinate',{tuple:true}],
  map:['rows projection','coordinates','method','map'],
  collectRows:['coordinates','queue','method','collect::<Vec<_>>'],
  queue:['','queue','queue',null,['operator','owned']],
  payloadRef:['row','item','field','0'],
  family:['row','owner','field','1'],
  sequence:['row','epoch','field','2'],
  widecost:['ticks','wide','call','u128::from'],
  widefrequency:['uses','wide','cast','u128'],
  widebytes:['extent','wide','checkedCall','u128::try_from'],
  widespan:['distance','wide','cast','u128'],
  factor:['wide wide','wide','member','checked_mul'],
  sum:['wide wide','wide','member','checked_add'],
  nothing:['','wide','literal','0u128'],
  times:['wide wide wide','wide wide','method','carrying_mul'],
  limbs:['wide wide wide','triple','tuple'],
  refWide:['triple','wideRef','borrow','&'],
  refWord:['epoch','wordRef','borrow','&'],
  compareWide:['triple wideRef','ordering','method','cmp'],
  compareWord:['epoch wordRef','ordering','method','cmp'],
  then:['ordering ordering','ordering','method','then'],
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
  settle:['pub fn settle(&mut self,capacity:usize)',{self:'store',capacity:'extent'},'effect'],
  compare:['fn compare(a:&(&Product,&Input,usize,&Operator,&Key),b:&(&Product,&Input,usize,&Operator,&Key),epoch:usize)->Ordering',
    {a:'row',b:'row',epoch:'epoch'},'ordering']
};


// Only a sufficient prefix of the ordered live coordinates is substitutable.
// The two nested enumerations cover each (input, operator) exactly once.
// A borrowed row may reorder these pairs but cannot substitute its key.
function sufficient({candidates,floor,owners,bound,frontier,sort,ranking,repay}){
  assert.deepEqual(candidates,{prior:'exhausted',outputs:['ranks'],value:['list',['total',['values',['index','self']]]]});
  assert.deepEqual(floor,{prior:'candidates',outputs:['floor'],value:['charge','self']});
  assert.equal(owners.prior,'floor');
  assert.deepEqual(owners.each,['inputs',['owners','self']]);
  const [key,input]=owners.bind;
  const members=owners.body.nodes[owners.body.root];
  assert.equal(members.prior,'released');
  assert.deepEqual(members.each,['results',['members',input]]);
  const [op,item]=members.bind;
  // A singleton releases its backing with the only result. For every
  // other owner, withholding the whole backing is a safe lower bound.
  const memberNodes=members.body.nodes;
  assert.deepEqual(owners.body.nodes.released,{prior:null,outputs:['extra'],
    value:['select',['equal',['length',['members',input]],['unit']],['backing',input],['zero']]});
  assert.deepEqual(memberNodes.limit,{prior:null,outputs:[],
    value:['update','floor',['lower','floor',['plus',['stored',item],'extra']]]});
  assert.deepEqual(memberNodes[members.body.root],{prior:'limit',outputs:[],
    value:['append','ranks',['tuple',item,input,['ordinal','ranks'],op,key]]});
  // A proper prefix must cover the whole deficit. Check its cut and
  // order against the comparator consumed by the withdrawal queue.
  assert.deepEqual(bound,{prior:'owners',outputs:['needed'],
    value:['ceiling',['group',['less',['charge','self'],'capacity']],'floor']});
  assert.deepEqual(frontier,{prior:'bound',select:['exceeds',['cardinality','ranks'],'needed'],
    yes:{root:'trim',nodes:{
      partition:{prior:null,outputs:[],value:['partition','ranks',['less','needed',['unit']],
        ['ordering',['u','v'],['compare','u','v','epoch']]]},
      trim:{prior:'partition',outputs:[],value:['truncate','ranks','needed']}
    }},no:null});
  const [a,b]=sort.value[2][1];
  assert.deepEqual(sort,{prior:'frontier',outputs:[],value:['sort','ranks',['ordering',[a,b],['compare',b,a,'epoch']]]});
  const [,,,base,owner]=ranking.value[1][2][1];
  assert.deepEqual(ranking,{prior:'sort',outputs:['ranks'],rebind:true,
    value:['collectRows',['map',['consume','ranks'],['coordinates',[null,null,null,base,owner],
      ['identity',['dereference',base],['clone',owner]]]]]});
  assert.equal(repay.prior,'ranking');
  assert.deepEqual(repay.bind,['base','key']);
}

export function compile(domain,kappa){
  const {graphs,authority,order,...rest}=domain;
  assert.deepEqual(graphs.compare,comparison(order));
  sufficient(graphs.settle.nodes);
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
function invariant(source,derived){
  const start=source.indexOf('let mut ranks');
  const end=source.indexOf('while ',start);
  assert.ok(start>0&&end>start);
  const prefix=source.slice(0,start),suffix=source.slice(end);
  if(!derived)return prefix+suffix.replace(/Reverse\(\(\s*_,\s*_,\s*_,\s*base,\s*key\)\)/,'(base,key)');
  return prefix+suffix.replace(/^    fn compare\([^]*?^    }\n/m,'');
}
export function reconcile(old,physical,generated,domain,kappa){
  const marker='impl Products {';
  const parts=old.split(marker);
  assert.equal(parts.length,2);
  assert.equal(physical,parts[0].replace('collections::{BTreeMap, BinaryHeap}','collections::BTreeMap')
    .replace('use core::cmp::{Ordering, Reverse};','use core::cmp::Ordering;')+'include!("../'+unit+'");\n','changed store adapter');
  assert.equal(generated,compile(domain,kappa).source);
  const expected=tokens(invariant(marker+parts[1],false)),actual=tokens(invariant(generated,true));
  assert.deepEqual(actual,expected,'unverified store substitution');
  return tokens(generated).length;
}
