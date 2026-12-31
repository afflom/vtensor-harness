// Physical carrier vocabulary for a scoped, interned relation. Order,
// optional observation, publication and withdrawal belong to its graph.
import assert from 'node:assert/strict';
import {regions} from './regions.mjs';

export const unit='.local/system/ancestry.rs',adapter='src/paths.rs';
const abi={
  emptyEdges:['','edges','call','BTreeMap::new'],
  emptyOrder:['','ordered','call','BTreeSet::new'],
  zero:['','extent','literal','0'],
  initial:['edges ordered extent extent','index','record','Self',['edges','order','next','bytes']],
  edges:['index','edges','field','edges'],
  order:['index','ordered','field','order'],
  next:['index','extent','field','next'],
  bytes:['index','extent','field','bytes'],
  length:['edges','extent','method','len'],
  pair:['prefix symbol','edge','tuple'],
  key:['edge','key','borrow','&'],
  lookup:['edges key','optional:node','method','get'],
  lookupMut:['edges key','optional:mutable','method','get_mut'],
  present:['optional:mutable','mutable','propagate'],
  last:['mutable','epoch','field','last'],
  changed:['epoch epoch','flag','binary','!='],
  id:['mutable','prefix','field','id'],
  descending:['prefix','reverse','call','Reverse'],
  rank:['epoch reverse edge','rank','tuple'],
  rankKey:['rank','reference','borrow','&'],
  erase:['ordered reference','flag','method','remove'],
  insert:['ordered rank','flag','method','insert'],
  require:['flag','effect','predicate'],
  removeRank:['flag','effect','predicate'],
  placeRank:['flag','effect','predicate'],
  stamp:['epoch epoch','effect','assign','='],
  held:['mutable','optional:mutable','call','Some'],
  access:['index edge epoch','optional:mutable','method','touch'],
  output:['mutable','optional:value','field','readout'],
  view:['optional:value','optional:borrowed','method','as_ref'],
  available:['optional:borrowed','borrowed','propagate'],
  outcome:['prefix borrowed','outcome','tuple'],
  confirmed:['outcome','optional:prefix,borrowed','call','Some'],
  root:['','prefix','literal','ROOT'],
  absent:['','optional:borrowed','literal','None'],
  cursor:['extent prefix prefix optional:borrowed','cursor','record','Resolution',['matched','tip','live','readout']],
  split:['sequence','optional:&symbol,each:&symbol','method','split_last'],
  tip:['cursor','prefix','field','tip',null,[0]],
  matched:['cursor','extent','field','matched',null,[0]],
  live:['cursor','prefix','field','live',null,[0]],
  selected:['cursor','optional:borrowed','field','readout',null,[0]],
  moveTip:['prefix prefix','effect','assign','='],
  increment:['extent extent','effect','assign','+='],
  one:['','extent','literal','1'],
  terminal:['index prefix symbol epoch','optional:prefix,borrowed','method','terminal'],
  found:['borrowed','optional:borrowed','call','Some'],
  remember:['optional:borrowed optional:borrowed','effect','assign','='],
  borrow:['optional:value','optional:borrowed','borrow','&'],
  shared:['value','borrowed','view'],
  scalars:['borrowed','scalars','method','iter'],
  projection:['scalar','conversion','lambda','word',{}],
  bits:['scalar','word','method','to_bits'],
  words:['scalars conversion','words','method','map'],
  sameWords:['words words','flag','method','eq'],
  owned:['value','optional:value','call','Some'],
  attach:['optional:value optional:value','effect','assign','='],
  add:['extent extent','extent','member','checked_add'],
  issue:['extent extent','effect','assign','='],
  account:['extent extent','effect','assign','='],
  identity:['extent','prefix','call','Prefix'],
  node:['prefix state optional:value epoch extent','entry','record','Node',['id','state','readout','last','charge']],
  publish:['edges edge entry','effect','method','insert'],
  unrestricted:['','optional:epoch','literal','None'],
  settle:['index extent optional:epoch','effect','method','prune'],
  exceeds:['extent extent','flag','binary','>'],
  ordered:['','ordered','ordered','first','pop_first',['epoch','reverse','edge']],
  guard:['epoch','optional:epoch','call','Some'],
  pinned:['optional:epoch optional:epoch','flag','binary','=='],
  remove:['edges key','entry','member','remove'],
  charge:['entry','extent','field','charge'],
  debit:['extent extent','effect','assign','-=']
};
const methods={
  default:['fn default()->Self',{},'index'],
  len:['pub fn len(&self)->usize',{self:'index'},'extent'],
  get:['pub fn get(&self,parent:Prefix,token:usize)->Option<&Node<T>>',{self:'index',parent:'prefix',token:'symbol'},'optional:node'],
  touch:['fn touch(&mut self,edge:Edge,request:usize)->Option<&mut Node<T>>',{self:'index',edge:'edge',request:'epoch'},'optional:mutable'],
  terminal:['pub fn terminal(&mut self,parent:Prefix,token:usize,request:usize)->Option<(Prefix,&Vec<f32>)>',
    {self:'index',parent:'prefix',token:'symbol',request:'epoch'},'optional:prefix,borrowed'],
  resolve:["pub fn resolve(&mut self,ids:&[usize],request:usize,live_len:usize)->Resolution<'_>",
    {self:'index',ids:'sequence',request:'epoch',live_len:'extent'},'cursor'],
  publish:['pub fn publish(&mut self,parent:Prefix,token:usize,state:T,readout:Option<Vec<f32>>,charge:usize,request:usize)->Prefix',
    {self:'index',parent:'prefix',token:'symbol',state:'state',readout:'optional:value',charge:'extent',request:'epoch'},'prefix'],
  trim:['pub fn trim(&mut self,budget:usize)',{self:'index',budget:'extent'},'effect'],
  prune:['pub fn prune(&mut self,budget:usize,protected:Option<usize>)',
    {self:'index',budget:'extent',protected:'optional:epoch'},'effect']
};
const constructor='impl<T> Default for Paths<T> {';
export function compile(domain,kappa){
  const {graphs,authority,...rest}=domain;
  assert.deepEqual(rest,{});
  assert.deepEqual(Object.keys(graphs).sort(),Object.keys(methods).sort());
  assert.deepEqual(authority,{
    touch:{removeRank:['held','displaced'],placeRank:['displaced','relinked'],stamp:['relinked','held']},
    publish:{attach:['held','held'],issue:['held','issued'],account:['issued','charged'],
      placeRank:['charged','indexed'],publish:['indexed','held']},
    prune:{remove:['held','held'],debit:['held','held']}
  });
  const lines=[],proof=[];
  for(const [heading,keys] of [[constructor,['default']],['impl<T> Paths<T> {',Object.keys(methods).slice(1)]]){
    lines.push(heading);
    for(const key of keys){
      const [signature,params,result]=methods[key];
      const {source,trace,events}=regions(graphs[key],params,result,abi,authority[key]??{},'held','held',true);
      lines.push('    '+signature+'{',source,'    }');
      proof.push([key,trace,events]);
    }
    lines.push('}');
  }
  const source=lines.join('\n')+'\n';
  return {source,proof,resolution:kappa(Buffer.from(JSON.stringify([proof,source])))};
}

// Check the whole original realization, including every short-circuit,
// publication and removal. No recognized text is executed by this reader.
function lex(source){
  const re=/\s+|\/\/[^\n]*|[A-Za-z_]\w*|\d+|::|->|=>|\+=|-=|==|!=|[(){}.,:;<>|&*!=+\[\]'?-]/y;
  const sequence=[];
  for(let offset=0;offset<source.length;){
    re.lastIndex=offset;
    const token=re.exec(source)?.[0];
    assert.ok(token,'unrecognized relation token at '+offset);
    if(!/^\s|^\/\//.test(token))sequence.push(token);
    offset=re.lastIndex;
  }
  return sequence.filter((v,i)=>v!==','||!['}',')'].includes(sequence[i+1]));
}
export function reconcile(old,physical,generated){
  const parts=old.split(constructor);
  assert.equal(parts.length,2);
  assert.equal(physical,parts[0]+'include!("../'+unit+'");\n','changed path descriptor');
  const expected=lex(constructor+parts[1]),actual=lex(generated);
  const i=actual.findIndex((x,j)=>x!==expected[j]);
  assert.ok(i===-1&&expected.length===actual.length,
    'changed ancestry at '+i+': '+expected.slice(i,i+10)+' versus '+actual.slice(i,i+10));
  return actual.length;
}
