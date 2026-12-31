// Independently invert the delivery substitution before replaying older
// semantic witnesses. Never use the emitter to decide what was observed.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
const frontier='.local/system/frontier.rs',adapter='src/projection.rs',storage='src/context.rs';
const read=file=>JSON.parse(readFileSync(file));
const digest=(kappa,value)=>kappa(Buffer.from(value));

function sequence(source,words){
  let at=0;
  for(const piece of words){
    const i=source.indexOf(piece,at);
    assert(i>=at,'missing or out of order '+piece);
    at=i+piece.length;
  }
}
function inverse(body,original,expected){
  const [head,rest,...extra]=original.split('            let logits=');
  assert.equal(extra.length,0);
  const foot=rest.slice(rest.indexOf('        }).pop().unwrap();'));
  assert(foot.length>1&&body.startsWith(head));
  const [projection,summary,...tail]=body.slice(head.length).split(foot);
  assert(summary&&tail.length===0);
  const ports=Array.from(projection.matchAll(/^ +Program::(\w+)=>projection\.consume::<packed::(\w+)>\(&\[Key::(\w+)\(input\)\],delivery\),$/gm),
    ([,variant,kernel,view])=>({variant,kernel,view}));
  assert.deepEqual(ports,expected);
  assert.equal(projection.split('=>').length,ports.length+1);
  sequence(projection,['let &[input]=inputs else','let rows=op.weight.rows;', 'let kernel=op.weight.kernel();',
    'Frontier::projection(f.db,op,1);','OrderedSummary::new();','result.extend(index,part);',
    'Delivery::Reduce(observation_extent(rows),&mut reduce);','match kernel{','drop(window);',
    'result.finish(rows);','reduced+=scores.count;','reduction_ticks+=cost;','vec![scores]']);
  sequence(summary,['rows.min(blake3::CHUNK_LEN/size_of::<f32>())','count:0,first:None,wire:blake3::Hasher::new()',
    'assert_eq!(index,self.count);','let at=selection::winner(part);',
    'self.first.is_none_or(|(_,v)|selection::winner(&[v,part[at]])!=0)',
    'self.first=Some((index+at,part[at]));','#[cfg(target_endian="little")]',
    'self.wire.update(unsafe{core::slice::from_raw_parts(part.as_ptr().cast::<u8>(),core::mem::size_of_val(part))});',
    '#[cfg(target_endian="big")]','for x in part{self.wire.update(&x.to_le_bytes());}',
    'self.count+=part.len();','assert_eq!(self.count,rows);','assert!(u32::try_from(rows-1).is_ok());',
    'let winner=self.first.unwrap().0;','let digest=*self.wire.finalize().as_bytes();','reuse::Scores{count:rows,winner,digest}']);
  return ports;
}

export function reconcile(kappa,decoder,files,receipt,planning){
  // A forged body and a self-consistent witness must still match the
  // independently generated physical compilation inventory.
  assert.equal(planning.decoder,decoder.modelKappa);
  for(const [name,item] of Object.entries(planning.artifacts)){
    const path='.local/system/'+name+'.rs';
    assert.equal(receipt.artifacts[path],item.address);
    if(path in files)assert.deepEqual(item,{address:digest(kappa,files[path]),bytes:Buffer.byteLength(files[path])});
  }
  const {observation,frontier:prior}=decoder.execution.equivalence.substitutions;
  const {relation,domain,evidence,bindings,ports,...rest}=observation;
  assert.deepEqual([relation,rest],['ordered observation',{}]);
  const candidate=readdirSync('checks').map(name=>'checks/'+name+'/').filter(path=>
    existsSync(path+'continuation.json')&&kappa(readFileSync(path+'continuation.json'))===evidence);
  assert.equal(candidate.length,1);
  const from=candidate[0];
  const old=read(from+'continuation.json'),original=read(from+'recording.json');
  const joins=readFileSync(from+'joins.rs','utf8');
  assert.equal(digest(kappa,joins),old.artifacts['.local/system/joins.rs']);
  assert.equal(kappa(readFileSync(from+'projection.rs')),old.artifacts[adapter]);
  const expected=Array.from(joins.matchAll(/^Self::(\w+)=>projection\.contract::<packed::(\w+)>\(src,Key::(\w+)\),$/gm),
    ([,variant,kernel,view])=>({variant,kernel,view}));
  assert(expected.length>0);
  assert.deepEqual(expected,ports);
  const checkpoints=structuredClone(receipt);
  const {artifacts,witness}=checkpoints;
  assert.deepEqual(witness.delivery,{domain,evidence,bindings,ports,before:old.artifacts[frontier],after:artifacts[frontier]});
  assert.deepEqual(Object.keys(bindings).sort(),[storage,adapter]);
  for(const name of [storage,adapter,frontier]){
    assert.equal(digest(kappa,files[name]),artifacts[name]);
    if(name!==frontier)assert.deepEqual(bindings[name],[old.artifacts[name],artifacts[name]]);
    artifacts[name]=old.artifacts[name];
  }
  assert.equal(artifacts['.local/system/joins.rs'],digest(kappa,joins));
  const {delivery,rule,...other}=witness;
  assert.deepEqual({...checkpoints,surfaceId:old.surfaceId,witness:{...other,rule:old.witness.rule}},old);
  const {[adapter]:transport,...common}=files;
  assert.deepEqual({...common,[storage]:original[storage],[frontier]:original[frontier]},original);
  for(const name of [frontier,storage])assert.equal(digest(kappa,original[name]),old.artifacts[name]);
  assert.equal(files[storage].replace(/    let rows = decode::observation_extent\(lex::count\(\)\);\n    let scores = platform::charge\(rows\.checked_mul\(size_of::<f32>\(\)\)\.ok_or\("capacity"\)\?\)\n        \.ok_or\("capacity"\)\?;/,
    '    let scores = lex::count().checked_mul(size_of::<f32>()).ok_or("capacity")?;'),original[storage]);
  sequence(transport,['Delivery::Columns => w.rows','assert_eq!(self.consumers, 1);','assert!(window > 0 && window <= w.rows);',
    'bound.checked_mul(stride).unwrap()','vec![0.; bound]','team::width().min(bound)','let mut next = 0;',
    '.rows(w.disk, w.off, stride, w.rows, self.through','assert_eq!(strip.len() % stride, 0);',
    'for part in strip.chunks(chunk)','let rows = part.len() / stride;','assert!(rows <= w.rows - next);',
    'if matches!(delivery, Delivery::Columns) { next } else { 0 }','targets.apply(part, stride, index, &kernel);',
    'if let Delivery::Reduce(_, consume)','core::slice::from_raw_parts(targets.columns[0], rows)',
    'consume(next, values);','next += rows;','assert_eq!(next, w.rows);','drop(targets);']);
  inverse(files[frontier],original[frontier],ports);
  const {graphs,readout}=prior.domain;
  const sites=[];
  for(const [method,{nodes}] of Object.entries(graphs))for(const [port,node] of Object.entries(nodes)){
    if(node.value?.[0]!=='resolveOne')continue;
    const {nodes:effects,root}=node.demand.graph;
    const chain=[];
    for(let name=root;name!==null;name=effects[name].prior){
      assert(!chain.includes(name));
      chain.unshift(name);
    }
    assert.equal(chain.length,Object.keys(effects).length);
    const [source,,selection,hash,,,answer,...extra]=chain.map(k=>effects[k]);
    assert.equal(extra.length,0);
    assert.deepEqual(source.value,['evaluate','f','op','inputs']);
    assert.deepEqual(source.outputs,[hash.input]);
    assert.deepEqual(selection.value,['choose',['logitsRef',hash.input]]);
    assert.equal(hash.consume,'fingerprint');
    assert.deepEqual(hash.wire,{element:'f32',order:'little'});
    assert.deepEqual(answer.observe,['results',['outcome',['cardinality',hash.input],selection.outputs[0],hash.output]]);
    sites.push({method,port,chain,source:source.value,wire:hash.wire,observations:answer.observe});
  }
  assert(sites.length);
  assert.deepEqual(domain,{sites,order:readout.order,coordinate:readout.rank.root,
    partition:['completeRows','increasing','joined'],identity:['count','coordinate','fingerprint'],
    publication:['finite','complete','ordered'],representation:['little','f32','blake3','chunk']});
  return {receipt:checkpoints,programs:original,delivery};
}

export function certify(bind,decoder,delivery,trial,rows,predecessor,extents,kappa){
  const {chunkBytes,scalarBytes,trials,refused}=trial;
  assert.equal(scalarBytes,Float32Array.BYTES_PER_ELEMENT);
  assert(Number.isSafeInteger(chunkBytes)&&chunkBytes>=scalarBytes&&chunkBytes%scalarBytes===0);
  assert(Number.isSafeInteger(trials)&&trials>0&&Number.isSafeInteger(refused)&&refused>0);
  assert.deepEqual(extents.width,['ceiling','size','record']);
  assert(extents.record.length>0&&Number.isSafeInteger(rows)&&rows>0);
  const unit=extents.record.length*BigUint64Array.BYTES_PER_ELEMENT;
  const readout=Math.ceil(Math.min(chunkBytes,scalarBytes*rows)/unit)*unit;
  const evidence=Object.fromEntries(['Summary.lean','ordered-summary.rs','row-delivery.rs','observation.rs'].map(path=>
    [path,kappa(readFileSync('tests/'+path))]));
  const admission=bind('summary.domain',{model:decoder.modelKappa,delivery},[predecessor]);
  const reservation=bind('summary.charge',{readout,rows,scalarBytes,chunkBytes,unit},[admission]);
  const resolutions=delivery.ports.map(port=>bind('summary.'+port.variant,port,[reservation]));
  const joined=bind('summary.join',delivery.domain.partition,resolutions);
  const publication=bind('summary.commit',{trial,evidence,identity:delivery.domain.identity},[joined]);
  return {readout,publication};
}
