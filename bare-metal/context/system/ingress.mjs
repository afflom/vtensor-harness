// Lower finite residuals to a typed observation over a fallible scalar source.
// Action coordinates are offsets into the ordered input, never transport cuts.
import assert from 'node:assert/strict';
import {compilePartition,quotient} from './residuals.mjs';
import {regions} from './regions.mjs';

export function automaton(spec,language){
  const {domain,contractions}=language;
  const raw=compilePartition(spec,contractions,domain);
  const {machine}=quotient(raw);
  const {table,intervals,initial}=machine;
  const width=table[initial].row.length;
  const range=intervals.map(([lo,column])=>'('+lo+','+column+')');
  const rows=table.map(({row})=>{
    assert.equal(row.length,width);
    return '['+row.map(([action,target])=>{
      assert.ok([null,'prior','end'].includes(action));
      assert.ok(target===null||table[target]);
      return '('+[action==='prior',action==='end',target===null?'None':'Some('+target+')']+')';
    }).join(',')+']';
  });
  const declarations=[
    'const INITIAL:usize='+initial+';',
    'static CLASSES:&[(u32,usize)]=&['+range.join(',')+'];',
    'static FINAL:&[bool]=&['+table.map(s=>s.finish).join(',')+'];',
    'static STEPS:&[[(bool,bool,Option<usize>);'+width+']]=&['+rows.join(',')+'];'
  ];
  return {machine,source:declarations.join('\n')};
}

// Physical operations on ordinary Rust values. No lexical predicates,
// vocabulary identities, transition targets or rewrite ranks live here.
const abi={
  zero:['','extent','literal','0usize'],
  increment:['extent extent','extent','binary','+'],
  before:['extent extent','flag','binary','<'],
  first:['','extent','literal','INITIAL'],
  blank:['','flag','literal','true'],
  buffer:['','buffer','call','alloc::string::String::new'],
  size:['buffer','extent','method','len'],
  fits:['buffer extent','allocation','method','try_reserve',null,[0]],
  reserved:['allocation','optional:unit','method','ok'],
  require:['optional:unit failure','effect','attempt'],
  capacity:['','failure','literal','"capacity"'],
  malformed:['','failure','literal','"utf8"'],
  append:['buffer scalar','effect','method','push',null,[0]],
  suffix:['buffer extent','str','tail'],
  prefix:['buffer extent','str','head'],
  group:['str','str','group'],
  characters:['str','characters','method','chars'],
  firstScalar:['characters','scalar','member','next'],
  width:['scalar','extent','method','len_utf8'],
  space:['scalar','flag','method','is_whitespace'],
  both:['flag flag','flag','binary','&&'],
  point:['scalar','code','cast','u32'],
  alphabet:['','alphabet','literal','CLASSES'],
  entry:['interval','code','field','0'],
  covers:['code code','flag','binary','<='],
  contains:['interval','predicate','lambda','flag',{}],
  upper:['alphabet predicate','extent','method','partition_point'],
  column:['alphabet extent','interval','at'],
  symbol:['interval','extent','field','1'],
  steps:['','rows','literal','STEPS'],
  row:['rows extent','row','at'],
  action:['row extent','flag flag optional:extent','at'],
  exhausted:['','finals','literal','FINAL'],
  finalize:['finals extent','flag','at'],
  release:['buffer span','drain','method','drain',null,[0]],
  discard:['drain','effect','call','drop'],
  consumed:['extent','span','borrow','..'],
  work:['','workspace','call','Vec::new'],
  lease:['workspace','store','borrow','&mut ',null,[0]],
  slot:['store extent','cell','at'],
  length:['store','extent','method','len'],
  token:['cell','extent','field','id'],
  left:['cell','extent','field','left'],
  right:['cell','extent','field','right'],
  winner:['cell','extent','field','winner'],
  offer:['cell','optional:extent','field','offer'],
  ...Object.fromEntries(['token','left','right','winner','offer'].map(k=>{
    const ty=k==='offer'?'optional:extent':'extent';
    return ['set'+k,[ty+' '+ty,'effect','assign','=']];
  })),
  none:['','optional:extent','literal','None'],
  locate:['extent extent','optional:extent','call','locate'],
  double:['extent extent','extent','binary','*'],
  half:['extent extent','extent','binary','/'],
  two:['','extent','literal','2usize'],
  index:['store extent','extent','call','index'],
  key:['store extent','priority','call','key'],
  choose:['store extent','extent','call','choose'],
  quote:['store extent','optional:extent','call','quote'],
  repair:['store extent','effect','call','repair'],
  price:['extent','extent','call','price'],
  pair:['extent extent','rank','tuple'],
  reverse:['rank','order','call','Reverse'],
  ordered:['order','priority','call','Some'],
  unranked:['','priority','literal','None'],
  dominates:['priority priority','flag','binary','>='],
  condition:['flag','flag','group'],
  positive:['flag extent','optional:extent','someIf'],
  present:['optional:extent','flag','method','is_some'],
  selected:['optional:extent','extent','method','unwrap'],
  replacement:['extent','extent','call','replacement'],
  initialPosition:['extent','optional:extent','call','Some'],
  encoded:['str','bytes','method','as_bytes'],
  exact:['bytes','optional:extent','call','exact'],
  eachByte:['bytes','octets','method','iter'],
  unitOf:['octetRef','mapping','lambda','extent',{}],
  unitId:['octetRef','extent','call','unit_id'],
  units:['octets mapping','symbols','method','map'],
  count:['symbols','extent','method','len'],
  enumerate:['symbols','each:extent,extent','method','enumerate'],
  slotsIn:['store','each:extent','indices'],
  reduce:['store symbols target','result:failure','call','reduce'],
  requirePositive:['flag','effect','predicate'],
  clear:['store','effect','method','clear'],
  reserveCells:['store extent','allocation','method','try_reserve'],
  descending:['extent','each:extent','reverseRange'],
  add:['store cell','effect','method','push'],
  previous:['extent extent','extent','method','saturating_sub'],
  cellRecord:['extent extent extent optional:extent extent','cell','record','Cell',['id','left','right','offer','winner']],
  success:['','result:failure','literal','Ok(())'],
  more:['target extent','allocation','method','try_reserve'],
  publish:['target extent','effect','method','push'],
  stage:['store str target','status','call','stage'],
  checked:['status','effect','checkedResult'],
  result:['flag','result:failure','call','Ok'],
  reject:['failure','result:failure','call','Err'],
  source:['input','scalarResult','call','scalar'],
  decoded:['scalarResult','optional:scalar','checkedResult'],
  unit:['','extent','literal','1usize'],
  subtract:['extent extent','extent','binary','-'],
  physical:['','carry','literal','[0u8;char::MAX.len_utf8()]'],
  slots:['carry','each:extent','indices'],
  octet:['input','optional:octet','method','next'],
  cell:['carry extent','octet','at',null,null,[0]],
  store:['octet octet','effect','assign','='],
  bytes:['carry extent','bytes','head'],
  utf8:['bytes','validation','call','core::str::from_utf8'],
  valid:['validation','optional:str','method','ok'],
  invalid:['validation','optional:invalid','method','err'],
  broken:['invalid','optional:extent','method','error_len'],
  certain:['optional:extent','flag','method','is_some'],
  scalarResult:['optional:scalar','result:failure','call','Ok'],
  empty:['','optional:scalar','literal','None'],
  scalarValue:['scalar','optional:scalar','call','Some']
};

export function lowerIngress(domain){
  const bindings={
    quote:['fn quote(cells:&[Cell],i:usize)->Option<usize>',{cells:'store',i:'extent'},'optional:extent'],
    index:['fn index(cells:&[Cell],k:usize)->usize',{cells:'store',k:'extent'},'extent'],
    key:['fn key(cells:&[Cell],i:usize)->Option<Reverse<(usize,usize)>>',{cells:'store',i:'extent'},'priority'],
    choose:['fn choose(cells:&[Cell],node:usize)->usize',{cells:'store',node:'extent'},'extent'],
    repair:['fn repair(cells:&mut [Cell],i:usize)',{cells:'store',i:'extent'},'effect'],
    reduce:['pub(crate) fn reduce(cells:&mut Vec<Cell>,source:impl ExactSizeIterator<Item=usize>,ids:&mut Vec<usize>)->Result<(),&\'static str>',{cells:'store',source:'symbols',ids:'target'}],
    stage:['fn stage(cells:&mut Vec<Cell>,segment:&str,ids:&mut Vec<usize>)->Result<(),&\'static str>',{cells:'store',segment:'str',ids:'target'}],
    scalar:['fn scalar(input:&mut impl Iterator<Item=u8>)->Result<Option<char>,&\'static str>',{input:'input'}],
    consume:['pub fn consume(input:&mut impl Iterator<Item=u8>,ids:&mut Vec<usize>)->Result<bool,&\'static str>',{input:'input',ids:'target'}]
  };
  assert.deepEqual(Object.keys(domain).sort(),Object.keys(bindings).sort());
  const trace={};
  const source=Object.entries(bindings).map(([key,[signature,args,result='result:failure']])=>{
    const {source,events,trace:terms}=regions(domain[key],args,result,abi,{},'private','private',true);
    trace[key]={events,terms};
    return signature+'{\n'+source+'\n}';
  }).join('\n');
  return {source,trace};
}
