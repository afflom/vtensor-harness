// Factor a closed, ordered set of row consumers through a common prefix.
// The rank program and the wire codec are identities of the computation.
// The granularity at which the consumer accepts bytes belongs to delivery.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export const adapter='src/projection.rs';
export const region='.local/system/frontier.rs';

export function obligations(program){
  const {frontier}=program.equivalence.substitutions;
  const {readout,graphs}=frontier.domain;
  const sites=[];
  for(const [method,graph] of Object.entries(graphs)){
    for(const [port,node] of Object.entries(graph.nodes)){
      if(node.value?.[0]!=='resolveOne')continue;
      const {root,nodes}=node.demand.graph;
      const chain=[];
      for(let name=root;name!==null;name=nodes[name].prior){
        assert(!chain.includes(name),'cyclic effect');
        chain.unshift(name);
      }
      assert.equal(chain.length,Object.keys(nodes).length);
      const [source,begin,select,hash,count,timer,outcome,...other]=chain.map(k=>nodes[k]);
      assert(!other.length);
      assert.equal(source.value[0],'evaluate');
      assert.deepEqual(begin.value,['now']);
      const [rows]=source.outputs;
      assert.deepEqual(select.value,['choose',['logitsRef',rows]]);
      assert.equal(hash.input,rows);
      assert.deepEqual(hash.wire,{element:'f32',order:'little'});
      assert.equal(hash.consume,'fingerprint');
      assert.deepEqual(count.value,['increment',['reduced',['receipt',['database','f']]],['cardinality',rows]]);
      assert.deepEqual(timer.value,['contribute',['reductionTicks',['receipt',['database','f']]],
        ['elapsed',['now'],begin.outputs[0]]]);
      assert.deepEqual(outcome.observe,['results',['outcome',['cardinality',rows],select.outputs[0],hash.output]]);
      assert.deepEqual(node.value[3],['coordinates','key']);
      sites.push({method,port,chain,source:source.value,wire:hash.wire,observations:outcome.observe});
    }
  }
  assert(sites.length,'no ordered consumption');
  assert.deepEqual(readout.rank.nodes.output.value,['resultCell',['firstIndex']]);
  assert.deepEqual(readout.rank.nodes.reduce.value,['valid',['indexed','scores',['writeCell','id']]]);
  return {sites,order:readout.order,coordinate:readout.rank.root,
    partition:['completeRows','increasing','joined'],identity:['count','coordinate','fingerprint'],
    publication:['finite','complete','ordered'],representation:['little','f32','blake3','chunk']};
}

// The dispatched kernels and packet views are recovered from the admitted
// ordinary contraction. No tag or layout can supply its own rank function.
export function dispatch(joins){
  const body=joins.split('fn execute(')[1].split('match self{\n')[1].split('\n}}')[0];
  return body.split('\n').map(line=>{
    const [,variant,kernel,view]=/^Self::(\w+)=>projection\.contract::<packed::(\w+)>\(src,Key::(\w+)\),$/.exec(line);
    return {variant,kernel,view};
  });
}

export function lower(program,source){
  const {domain,ports}=program.equivalence.substitutions.observation;
  assert.deepEqual(domain,obligations(program));
  const lines=source.split('\n');
  const compiled=domain.sites.map(({source:[,f,op,inputs]})=>{
    const first=lines.findIndex(l=>l.trim().startsWith('let logits='+f+'.evaluate('+op+','+inputs+')'));
    const last=lines.findIndex(l=>l.trim().startsWith('vec![reuse::Scores{'));
    assert(first>=0&&first<last);
    const expression=[
      'let &[input]='+inputs+' else {panic!("observation cardinality")};',
      'let rows='+op+'.weight.rows;',
      'let kernel='+op+'.weight.kernel();',
      'let projection=Frontier::projection('+f+'.db,'+op+',1);',
      'let mut result=OrderedSummary::new();',
      'let mut reduce=|index,part:&[f32]|result.extend(index,part);',
      'let delivery=projection::Delivery::Reduce(observation_extent(rows),&mut reduce);',
      'let window=match kernel{',...ports.map(({variant,kernel,view})=>'Program::'+variant+'=>projection.consume::<packed::'+kernel+'>(&[Key::'+view+'(input)],delivery),'),'};',
      'drop(window);',
      'let (scores,cost)=result.finish(rows);',
      f+'.db.receipt.reduced+=scores.count;',
      f+'.db.receipt.reduction_ticks+=cost;',
      'vec![scores]'
    ].map(l=>'            '+l);
    return {first,last,expression};
  });
  for(const {first,last,expression} of compiled.sort((a,b)=>b.first-a.first))
    lines.splice(first,last-first+1,...expression);
  return lines.join('\n')+summary(domain);
}

export function summary(domain){
  const [endian,type,codec,quantum]=domain.representation;
  assert.deepEqual([endian,type,codec,quantum],['little','f32','blake3','chunk']);
  return [
    'pub fn observation_extent(rows:usize)->usize{',
    '    rows.min('+codec+'::CHUNK_LEN/size_of::<'+type+'>())',
    '}',
    'struct OrderedSummary{',
    '    count:usize, first:Option<(usize,'+type+')>, wire:'+codec+'::Hasher, cost:u64,',
    '}',
    'impl OrderedSummary{',
    '    fn new()->Self{Self{count:0,first:None,wire:'+codec+'::Hasher::new(),cost:0}}',
    '    fn extend(&mut self,index:usize,part:&['+type+']){',
    '        let start=ticks();',
    '        assert_eq!(index,self.count);',
    '        let at=selection::winner(part);',
    '        if self.first.is_none_or(|(_,v)|selection::winner(&[v,part[at]])!=0){',
    '            self.first=Some((index+at,part[at]));',
    '        }',
    '        #[cfg(target_endian="'+endian+'")]',
    '        self.wire.update(unsafe{core::slice::from_raw_parts(part.as_ptr().cast::<u8>(),core::mem::size_of_val(part))});',
    '        #[cfg(target_endian="big")]',
    '        for x in part{self.wire.update(&x.to_le_bytes());}',
    '        self.count+=part.len();',
    '        self.cost+=ticks()-start;',
    '    }',
    '    fn finish(self,rows:usize)->(reuse::Scores,u64){',
    '        let start=ticks();',
    '        assert_eq!(self.count,rows);',
    '        assert!(u32::try_from(rows-1).is_ok());',
    '        let winner=self.first.unwrap().0;',
    '        let digest=*self.wire.finalize().as_bytes();',
    '        (reuse::Scores{count:rows,winner,digest},self.cost+(ticks()-start))',
    '    }',
    '}',''
  ].join('\n');
}

export function physical(program,joins,source){
  const rule=program.equivalence.substitutions.observation;
  assert.deepEqual(rule.ports,dispatch(joins));
  return lower(program,source);
}
export function check(program,path,kappa){
  const {relation,domain,ports,evidence,bindings,...extra}=program.equivalence.substitutions.observation;
  assert.equal(relation,'ordered observation');
  assert.deepEqual(domain,obligations(program));
  assert.deepEqual(extra,{});
  assert.deepEqual(Object.keys(bindings).sort(),['src/context.rs',adapter]);
  const prior=JSON.parse(readFileSync(path));
  assert.equal(prior.modelKappa,program.provider);
  for(const [name,[before,after]] of Object.entries(bindings)){
    assert.equal(before,prior.artifacts[name]);
    const {execution,persistence}=program.equivalence.substitutions;
    assert.equal(after,name===execution.adapter?execution.prior:persistence.bindings[name]?.[0]??kappa(readFileSync(name)));
  }
  const joins=readFileSync(path.replace(/continuation[.]json$/,'joins.rs'));
  assert.equal(kappa(joins),prior.artifacts['.local/system/joins.rs']);
  assert.deepEqual(ports,dispatch(joins.toString()));
  assert.equal(bindings['src/context.rs'][0],program.equivalence.substitutions.grants.bindings['src/context.rs'][1]);
  return {domain,ports,bindings,evidence};
}
