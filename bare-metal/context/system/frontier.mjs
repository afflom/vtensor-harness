// Typed calling convention for the sequence consumer. The operation table
// names provider capabilities. Conditional demand, phase transitions and
// the lifetime of each binding come from the addressed regions.
import assert from 'node:assert/strict';
import {regions,exclusiveEffects} from './regions.mjs';

const methods={
  new:[{},'sequence','pub fn new()->Self'],
  advance:[{self:'sequence',f:'frontier',first:'extent',predict:'flag'},'optional:row',
    "fn advance(&mut self,f:&mut Frontier<'_>,first:usize,predict:bool)->Option<V>"],
  generate:[{self:'sequence',db:'store',ids:'slice',limit:'extent',life:'life',emit:'sink',recording:'optional:recorder'},
    'optional:token',"fn generate(&mut self,db:&mut Store,ids:&[usize],limit:usize,life:&mut lifecycle::State,mut emit:impl FnMut(&[u8]),mut recording:Option<&mut Recording<'_>>,)->Option<usize>"],
  complete:[{self:'sequence',db:'store',ids:'slice',limit:'optional:extent',life:'life',emit:'sink'},
    'result:failure',"pub fn complete(&mut self,db:&mut Store,ids:&[usize],limit:Option<usize>,life:&mut lifecycle::State,mut emit:impl FnMut(&[u8]))->Result<(usize,usize,bool),&'static str>"],
  infer:[{self:'sequence',db:'store',ids:'slice',limit:'extent',life:'life',emit:'sink'},
    'optional:token',"pub fn infer(&mut self,db:&mut Store,ids:&[usize],limit:usize,life:&mut lifecycle::State,emit:impl FnMut(&[u8]))->Option<usize>"],
  predict:[{f:'frontier',readout:'view',pos:'extent',life:'life',emit:'sink'},
    'optional:token',"fn predict(f:&mut Frontier<'_>,readout:&V,pos:usize,life:&mut lifecycle::State,mut emit:impl FnMut(&[u8]))->Option<usize>"]
};

const abi={
  encode:['view','packet','call','Packet::new'],
  weights:['weight','oneWeight','array'],
  dense:['','selection','literal','demand::Selection::DENSE'],
  packetRef:['packet','packetRef','borrow','&'],
  lanesOf:['packetRef','packetGroup','singleton'],
  presentGroup:['packetGroup','optional:group','call','Some'],
  demandList:['optional:group','oneGroup','array'],
  plan:['frontier oneWeight selection oneGroup','operand','method','plan',null,[],'array'],
  kernel:['weight','kernel','method','kernel'],
  kind:['kernel','class','method','class'],
  accounting:['receipt','counters','borrow','&mut '],
  coordinate:['packet class counters','key','method','key'],
  demands:['receipt','extent','field','demands'],
  consumers:['receipt','extent','field','consumers'],
  required:['receipt','bytes','field','required_bytes'],
  addBytes:['bytes bytes','effect','assign','+='],
  width:['weight','bytes','field','len'],
  rows:['weight','extent','field','rows'],
  offset:['weight','offset','field','off'],
  operation:['offset','operator','call','Operator::Observation'],
  coordinates:['key','keys','singleton'],
  missing:['frontier keys','results','demand'],
  resolveOne:['frontier operator keys extent bytes demand:missing','score','oneResult','resolve'],
  evaluate:['frontier operand keys','vector:f32','oneResult','evaluate'],
  logitsRef:['vector:f32','scores','borrow','&'],
  choose:['scores','token','call','selection::winner'],
  fingerprint:['wire:little','digest','digest','blake3::hash'],
  reduced:['receipt','extent','field','reduced'],
  cardinality:['vector:f32','extent','method','len'],
  reductionTicks:['receipt','duration','field','reduction_ticks'],
  outcome:['extent token digest','score','record','reuse::Scores',['count','winner','digest']],
  results:['score','results','vector'],
  total:['score','extent','field','count'],
  vocabularySize:['','extent','call','lex::count'],
  selected:['score','token','field','winner'],
  fingerprintOf:['score','digest','field','digest'],
  hash:['digest','hash','call','blake3::Hash::from'],
  hex:['hash','hex','method','to_hex'],
  piece:['token','piece','call','lex::piece'],
  prediction:['extent token extent hex piece','effect','report','prediction {} token {} scores {} blake3:{} bytes {:?}'],
  terminal:['token','flag','call','lex::end'],
  unbound:['piece','flag','method','is_empty'],
  requireBound:['flag token','effect','check','unbound control token {}'],
  send:['sink piece','effect','invoke'],
  firstIndex:['','ordinal','literal','0'],
  resultCell:['ordinal','cell','array'],
  writeCell:['cell','oneIndex','borrow','&mut ',null,[0]],
  indexed:['scores oneIndex','validation','call','indexed'],
  valid:['validation','effect','unwrap','invalid vocabulary domain'],
  ordinal:['cell extent','ordinal','at'],
  token:['ordinal','token','cast','usize'],
  error:['','failure','literal','"context exhausted"'],
  remaining:['extent extent','optional:extent','method','checked_sub'],
  attempt:['optional:extent failure','extent','attempt'],
  defaulted:['optional:extent extent','extent','method','unwrap_or'],
  reject:['failure','result:failure','call','Err'],
  slot:['store','pathSlot','field','paths'],
  exclusive:['pathSlot','pathLease','borrow','&mut '],
  acquire:['pathLease','index','call','core::mem::take'],
  starts:['slice historyRef','flag','method','starts_with'],
  viewHistory:['history','historyRef','borrow','&'],
  bytes:['index','bytes','field','bytes'],
  request:['store','requestId','field','request'],
  resolve:['index slice requestId extent','extent prefix prefix optional:view','method','resolve',null,[0],
    ['paths::Resolution','matched','tip','live','readout']],
  maximum:['extent extent','extent','method','max'],
  reuse:['extent extent','effect','report','CONTINUATION reused {} added {}'],
  cow:['slice','inputView','call','alloc::borrow::Cow::Borrowed'],
  absent:['','optional:token','literal','None'],
  different:['extent extent','flag','binary','!='],
  pair:['optional:view prefix','optional:prefix,view','pairOption'],
  charge:['workspace','bytes','field','history_charge',null,[0]],
  span:['inputView','extent','method','len'],
  increment:['extent extent','effect','assign','+=',null,[0]],
  appendToken:['ownedInput token','effect','method','push'],
  edit:['inputView','ownedInput','method','to_mut',null,[0]],
  successor:['index prefix token requestId','optional:prefix,view','method','terminal',null,[0]],
  hasToken:['optional:token','flag','method','is_some'],
  historyEmpty:['history','flag','method','is_empty'],
  rooted:['inputView historyRef','flag','method','starts_with'],
  target:['sequence','sequenceSlot','borrow','*'],
  replace:['sequenceSlot sequence','effect','assign','='],
  fresh:['','sequence','call','Sequence::new'],
  archive:['store','archive','field','archive'],
  address:['archive','extent','field','cursor'],
  replay:['sequence frontier indexRef slice prefix prefix','extent','method','restore_path'],
  inspectPaths:['index','indexRef','borrow','&'],
  prefixOf:['inputView extent','slice','head'],
  replayTicks:['receipt','duration','field','replay_ticks'],
  contribute:['duration duration','effect','assign','+='],
  record:['indexMut optional:prefix bytes','journal','record','Recording',['paths','tip','charge']],
  lease:['index','indexMut','borrow','&mut ',null,[0]],
  anchorIf:['flag prefix','optional:prefix','method','then_some'],
  entryBytes:['','bytes','literal','Step::CHARGE'],
  remainder:['inputView extent','slice','tail'],
  observeWrites:['journal','recorder','borrow','&mut ',null,[0]],
  logged:['recorder','optional:recorder','call','Some'],
  unlogged:['','optional:recorder','literal','None'],
  generate:['sequence store slice extent life sink optional:recorder','optional:token','method','generate'],
  detachedCount:['extent','effect','report','READOUT resolved {}'],
  trim:['index bytes','effect','method','trim',null,[0]],
  budget:['store bytes extent','bytes','call','budget'],
  workspace:['','bytes','call','context::position_workspace'],
  entries:['index','extent','method','len'],
  summary:['extent extent flag extent bytes','effect','report','DEPENDENCIES matched {} reconstructed {} detached {} entries {} bytes {}'],
  release:['pathSlot index','effect','assign','='],
  finished:['optional:token','flag','method','is_none'],
  settled:['extent extent flag','outcome','tuple'],
  success:['outcome','result:failure','call','Ok'],
  sequence:['optional:row states history','sequence','record','Self',['readout','states','history']],
  vacant:['','optional:row','literal','None'],
  noView:['','optional:view','literal','None'],
  catalog:['','catalog','literal','STAGES'],
  depth:['catalog','extent','method','len'],
  emptyHistory:['','history','call','Vec::new'],
  interval:['extent extent','range','binary','..'],
  blank:['','state','call','State::default'],
  independent:['range state','states','collect'],
  zero:['','extent','literal','0'],
  unit:['','extent','literal','1'],
  context:['','extent','literal','CONTEXT'],
  history:['sequence','history','field','history'],
  size:['history','extent','method','len'],
  length:['slice','extent','method','len'],
  empty:['slice','flag','method','is_empty'],
  negate:['flag','flag','not'],
  group:['flag','flag','group'],
  all:['flag flag','flag','binary','&&'],
  either:['flag flag','flag','binary','||'],
  before:['extent extent','flag','binary','<'],
  within:['extent extent','flag','binary','<='],
  above:['extent extent','flag','binary','>'],
  minimum:['extent extent','extent','method','min'],
  add:['extent extent','extent','binary','+'],
  checkedSum:['extent extent','extent','member','checked_add'],
  difference:['extent extent','extent','binary','-'],
  require:['flag','effect','predicate'],
  quote:['rate extent','bytes','method','saturating_mul'],
  reservation:['frontier','bytes','field','reserve'],
  reserve:['bytes bytes','effect','assign','='],
  database:['frontier','store','field','db'],
  cursor:['store','extent','field','position'],
  position:['extent extent','effect','assign','='],
  global:['','layerIndex','literal','None'],
  parameter:['grant layerIndex port','weight','call','binding'],
  suffix:['history extent','slice','tail'],
  lookup:['frontier weight slice','list:row','method','table'],
  lanes:['','multiplicity','literal','STREAMS'],
  repeat:['row multiplicity','row','method','repeat'],
  exclusiveRows:['list:row','rowLease','borrow','&mut ',null,[0]],
  traverse:['sequence frontier rowLease flag','effect','method','traverse'],
  claims:['frontier','claims','field','claims'],
  claimed:['claims','extent','method','len'],
  receipt:['store','receipt','field','receipt'],
  fills:['receipt','extent','field','fills'],
  account:['extent extent extent extent extent','effect','report','frontier {}..{} stages {} claims {} fills {}'],
  last:['list:row','row','member','pop',null,[0]],
  visible:['flag row','optional:row','someIf'],
  readout:['sequence','optional:row','field','readout'],
  bound:['optional:row','flag','method','is_some'],
  capacity:['','extent','call','context::batch'],
  partition:['slice extent','slice slice','method','split_at'],
  append:['history slice','effect','method','extend_from_slice'],
  dispatch:['life','effect','method','begin_work'],
  confirm:['life','effect','method','confirm_work'],
  open:['store','workspace','call','Frontier::new'],
  borrow:['workspace','frontier','borrow','&mut ',null,[0]],
  now:['','tick','call','ticks'],
  elapsed:['tick tick','duration','binary','-'],
  inspect:['optional:recorder','optional:reader','borrow','&'],
  write:['optional:recorder','optional:writer','borrow','&mut ',null,[0]],
  capture:['reader frontier extent flag','effect','method','begin'],
  seal:['writer frontier slice optional:view duration','effect','method','confirm'],
  retain:['optional:row optional:row','effect','assign','='],
  advance:['sequence frontier extent flag','optional:row','method','advance'],
  layer:['frontier layerIndex grant','layer','call','Layer'],
  singleton:['row','rowView','singleton'],
  combine:['layer rowView ports','list:row unused','method','mix'],
  ready:['row','optional:row','call','Some'],
  borrowed:['optional:row','optional:view','method','as_ref'],
  necessary:['optional:view','view','method','unwrap'],
  owner:['workspace','store','field','db'],
  channel:['sink','output','borrow','&mut ',null,[0]],
  observe:['frontier view extent life output','optional:token','call','Self::predict'],
  result:['token','optional:token','call','Some'],
  extend:['history token','effect','method','push']
};

const fields=(record,keys)=>assert.deepEqual(Object.keys(record).sort(),keys.split(' ').sort());
const addr=(kappa,data)=>kappa(Buffer.from(JSON.stringify(data)));
function constant(name,type){
  assert.match(name,/^[A-Z][A-Z_0-9]*$/);
  return ['',type,'literal',name];
}

// Recover the two input transformations by their dependency and axes.
// Coordinate names and physical port names do not define the operation.
export function sourceRelation(projection,role){
  const {definition,inputs,ports,plan,successors}=projection;
  assert.equal(inputs.length,1);
  assert.equal(inputs[0].kind,'index');
  assert.equal(ports.length,1);
  assert.equal(successors.length,0);
  const [port]=ports;
  assert.equal(port.role,role+'.weight');
  const root=plan.find(n=>n.key===definition);
  const inner=plan.find(n=>n.key===root.sources[0]);
  assert.equal(plan.length,2);
  assert.deepEqual(root.sources,[inner.key]);
  assert.deepEqual(inner.sources,[port.key]);
  assert.equal(port.axes.length,2);
  assert.deepEqual(inner.select,{from:port.axes[1],indices:inputs[0].key});
  assert.deepEqual(inner.axes,[port.axes[0]]);
  assert.equal(root.axes.length,2);
  assert.equal(root.axes[0],inner.axes[0]);
  assert.ok(!port.axes.includes(root.axes[1]));
  assert.equal(root.type,inner.type);
  assert.equal(root.select,null);
  const meanings=[inner,root].map(op=>{
    assert.deepEqual(op.state,[]);
    assert.deepEqual(op.reduction,[]);
    const {primitive,arithmetic,attrs}=JSON.parse(op.meaning);
    assert.deepEqual(attrs,{});
    return [primitive,arithmetic];
  });
  assert.deepEqual(meanings.map(m=>m[0]),['lookup','repeat']);
  assert.equal(meanings[0][1],meanings[1][1]);
  return [inputs[0].key,port.key,...[inner,root].map(n=>[n.operation,n.key,n.type,n.axes])];
}

// The readout is a contraction over the activation axis followed
// by an index-valued observation. Bind the coefficient, input, reduction
// and ordered rank program before any request can enter this provider.
export function scoreRelation(output,selection,readout,relations,activation){
  fields(readout,'grant port rank order');
  const {grant,port,order}=readout;
  assert.ok(activation.includes(grant),'unadmitted readout');
  assert.deepEqual(relations.boundaries[grant],[relations.inputs[port]]);
  const matrix=output.ports.at(-1);
  assert.equal(matrix.role,relations.inputs[port]+'.weight');
  const projected=output.plan.find(n=>n.key===output.definition);
  const source=output.plan.find(n=>n.key===projected.sources[1]);
  assert.deepEqual(projected.sources,[matrix.key,source.key]);
  assert.equal(projected.kind,'number');
  assert.equal(projected.type,source.type);
  assert.equal(projected.axes.length,1);
  assert.equal(source.axes.length,1);
  assert.deepEqual(projected.reduction,source.axes);
  assert.deepEqual(matrix.axes,[...source.axes,...projected.axes]);
  assert.notEqual(matrix.axes[0],matrix.axes[1]);
  const [scores]=selection.inputs,[index]=selection.plan;
  assert.equal(output.successors.length,0);
  assert.equal(index.axes.length,1);
  assert.equal(selection.inputs.length,1);
  assert.equal(selection.plan.length,1);
  assert.equal(scores.kind,'number');
  assert.equal(scores.axes.length,1);
  assert.equal(scores.type,projected.type);
  assert.equal(index.key,selection.definition);
  assert.equal(index.kind,'index');
  assert.deepEqual(index.sources,[scores.key]);
  assert.deepEqual(index.reduction,[]);
  assert.deepEqual(selection.ports,[]);
  assert.deepEqual(selection.successors,[]);
  const law=JSON.parse(projected.meaning).arithmetic;
  for(const [node,primitive] of [[projected,'dot'],[index,'argmax']]){
    assert.deepEqual(JSON.parse(node.meaning),{primitive,attrs:{},arithmetic:law});
    assert.deepEqual(node.state,[]);
    assert.equal(node.select,null);
  }
  assert.deepEqual(order,{relation:relations.rank,program:relations.rankProgram});
  return [matrix.key,source.key,projected.operation,projected.type,index.operation,index.type,order];
}

import {specialize} from './grants.mjs';
export function projectFrontier(program,plans,kappa,cover){
  const {runtime,relations,equivalence}=program;
  const {domain}=equivalence.substitutions.frontier;
  fields(domain,'source target lifecycle graphs readout');
  const {source,target,lifecycle,graphs}=domain;
  fields(source,'grant port');
  fields(target,'group');
  fields(lifecycle,'entry transitions requires custody returns');
  fields(graphs,'new advance generate complete infer predict');
  const {sequence}=runtime;
  const {inputs,boundaries}=relations;
  const {boundaryGroups,activation}=equivalence.substitutions.scope.domain;
  const role=inputs[source.port],head=boundaryGroups[target.group];
  assert.ok(activation.includes(source.grant)&&activation.includes(head),'missing frontier grant');
  assert.deepEqual(boundaries[source.grant],[role]);
  const origin=sourceRelation(plans[sequence.source],role);
  const output=plans[sequence.observation],selection=plans[sequence.choice];
  assert.deepEqual(output.ports.slice(0,-1).map(p=>p.role),boundaries[head].map(p=>p+'.weight'));
  assert.equal(output.plan.at(-1).type,selection.inputs[0].type);
  const {grant,port}=domain.readout;
  const read=scoreRelation(output,selection,domain.readout,relations,activation);
  const provider={...abi,
    scoreGrant:constant(grant,'grant'),scorePort:constant('INPUT_'+port.toUpperCase(),'port'),
    embedding:constant(source.grant,'grant'),operand:constant('INPUT_'+source.port.toUpperCase(),'port'),
    head:constant(head,'grant'),ports:constant(target.group.toUpperCase()+'_PORTS','ports')};
  for(const mode of Object.keys(sequence.terminal))
    provider[mode+'Rate']=constant(mode.toUpperCase()+'_WORKSPACE','rate');
  const {transitions,entry,requires}=lifecycle;
  fields(transitions,'dispatch confirm observe');
  fields(entry,'new advance generate complete infer predict');
  fields(requires,'open capture advance traverse seal replay generate resolveOne evaluate choose fingerprint prediction send');
  const [active,running]=transitions.dispatch;
  assert.notEqual(active,running);
  assert.deepEqual(transitions.confirm,[running,active]);
  assert.deepEqual(transitions.observe,transitions.confirm);
  assert.deepEqual(entry,{new:active,advance:running,generate:active,complete:active,infer:active,predict:running});
  assert.deepEqual(lifecycle.returns,{predict:active});
  assert.deepEqual(requires,{open:running,capture:running,advance:running,traverse:running,seal:active,replay:running,generate:active,
    resolveOne:running,evaluate:running,choose:running,fingerprint:running,prediction:active,send:active});
  const capabilities={...transitions,...Object.fromEntries(Object.entries(requires).map(([op,s])=>[op,[s,s]]))};
  const {custody}=lifecycle;
  assert.deepEqual(custody,{owner:'complete',take:'acquire',give:'release',
    uses:['bytes','resolve','successor','replay','record','entries','trim','generate']});
  const bindings=[origin,output.definition,selection.definition,read],proof=[],parts=[];
  for(const [name,[parameters,type,signature]] of Object.entries(methods)){
    const effects=name===custody.owner
      ?exclusiveEffects(custody,capabilities,entry[name]):capabilities;
    const {source,trace,events}=regions(graphs[name],parameters,type,provider,effects,entry[name],lifecycle.returns[name]??entry[name]);
    const method=cover?specialize(name,signature,source,cover):{signature,source};
    parts.push('    '+method.signature+'{',method.source,'    }');
    proof.push([name,trace,events]);
  }
  const code=['impl Sequence {',...parts,'}',''].join('\n');
  const rank=regions(domain.readout.rank,{scores:'scores'},'token',provider,capabilities,running);
  const winner=['pub fn winner(scores:&[f32])->usize{',rank.source,'}',''].join('\n');
  proof.push(['winner',rank.trace,rank.events]);
  return {code,winner,proof,bindings,resolution:addr(kappa,[bindings,proof,code,winner])};
}

export function linkEvents({states,events,cells},lifecycle){
  for(const [op,[from,to]] of Object.entries(lifecycle.transitions)){
    const event=events.indexOf(op==='observe'?'confirm':op);
    const start=states.indexOf(from);
    assert.ok(start>=0&&event>=0&&cells[start][event]>=0&&states[cells[start][event]]===to,
      'unadmitted lifecycle transition');
  }
}

// Translation validation only. Archived source never enters the emitter.
// The checked sublanguage has no comments, escaped strings, raw strings,
// decimal literals, attributes or macro definitions. Keep joint operators
// and string contents intact, including spaces in the reporting format.
function tokens(body){
  const lex=/\s+|"[^"\\\n]*"|'_|'static|[a-zA-Z_][a-zA-Z_0-9]*|[0-9]+|::|->|&&|\|\||==|<=|>=|!=|\+=|\.\.|[#!|&*(){}.,:;?<>+=\[\]-]/y;
  const out=[];
  let pos=0;
  while(pos<body.length){
    const match=lex.exec(body);
    assert.ok(match,'unsupported frontier token at '+pos);
    pos=lex.lastIndex;
    if(match[0].trim())out.push(match[0]);
  }
  return out;
}

// Extract implementation items at the verified module boundary. The only
// optional punctuation is a trailing separator in a multi-element list.
function items(text){
  const stack=[],out=[];
  for(const token of tokens(text)){
    if(['(','[','{'].includes(token))stack.push({open:token,separators:0});
    if(token===','&&stack.length)stack.at(-1).separators++;
    if([')',']','}'].includes(token)){
      const top=stack.pop();
      assert.equal(top.open,'([{'[')]}'.indexOf(token)]);
      if(out.at(-1)===','&&top.separators>1)out.pop();
    }
    out.push(token);
  }
  assert.equal(stack.length,0);
  return out;
}

export const caller='src/decode.rs',unit='.local/system/frontier.rs';
export function detach(source){
  const bodies=[];
  let residual=source;
  for(const key of Object.keys(methods)){
    const start=new RegExp('^    (?:pub )?fn '+key+'\\(','gm');
    const matches=[...source.matchAll(start)];
    assert.equal(matches.length,1,'ambiguous method '+key);
    const i=matches[0].index,end=source.indexOf('\n    }',i);
    assert.ok(end>i);
    const body=source.slice(i,end+6);
    bodies.push(body);
    if(key==='advance'||key==='complete'){
      const anchor=residual.indexOf('impl Sequence {\n')+'impl Sequence {\n'.length;
      const comments=residual.slice(anchor,residual.indexOf(body));
      assert.ok(comments.split('\n').every(line=>!line.trim()||line.startsWith('    //')));
      residual=residual.slice(0,anchor)+residual.slice(residual.indexOf(body));
    }
    residual=residual.replace(body+'\n','');
  }
  const tag='impl Sequence {\n';
  const start=residual.indexOf(tag);
  assert.ok(start>=0);
  assert.equal(residual.slice(start,start+tag.length+2),tag+'}\n');
  residual=residual.slice(0,start)+residual.slice(start+tag.length+2);
  const include='include!("../'+unit+'");\n';
  return {residual:residual.slice(0,start)+include+residual.slice(start),bodies};
}

export function verifyExtraction(prior,remaining,projection){
  const {residual,bodies}=detach(prior);
  assert.equal(remaining,residual,'unaccounted sequence implementation');
  const reference=['impl','Sequence','{',...bodies.flatMap(body=>
    items(body.replace(/^    +\/\/[^\n]*$/gm,''))),'}'];
  assert.deepEqual(items(projection),reference,'changed frontier program');
  return reference.length;
}

export const selector='src/selection.rs',choiceUnit='.local/system/winner.rs';
export function extractChoice(source){
  const start=source.indexOf('pub fn winner(');
  const end=source.indexOf('\n}',start)+2;
  assert.ok(start>=0&&end>start&&source.lastIndexOf('pub fn winner(')===start);
  return {remaining:source.slice(0,start)+'include!("../'+choiceUnit+'");'+source.slice(end),
    body:source.slice(start,end)};
}

export function verifyChoice(prior,adapter,projection){
  const {remaining,body}=extractChoice(prior);
  assert.equal(remaining,adapter,'unverified rank adapter');
  const proof=items(body);
  assert.deepEqual(items(projection),proof,'changed rank program');
  return proof.length;
}
