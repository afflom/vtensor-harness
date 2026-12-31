// Independent inverse. Start from the actual caller, physical methods and
// accepted predecessor. No imports from either region or sequence compiler.
import assert from 'node:assert/strict';
import {erase} from './grant-flow.mjs';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
const read=path=>JSON.parse(readFileSync(path));
const file='src/decode.rs',physical='.local/system/frontier.rs';
const stages=['new','advance','generate'];
const digest=(kappa,value)=>kappa(Buffer.from(value));

function lex(body){
  const units=body.match(/"[^"\n]*"|[A-Za-z0-9_]+|'_|'static|::|->|<=|>=|==|!=|\+=|&&|\|\||\.\.|[^\s]/g);
  // The source contains trailing commas only on compound field lists
  // and calls. Reject attempts to omit operands rather than separators.
  return units.filter((t,i)=>!(t===','&&[')', '}'].includes(units[i+1])));
}
export function recover(kappa,domain,files,receipt){
  const {evidence,resolution}=domain;
  const matches=readdirSync('checks').map(key=>'checks/'+key+'/')
    .filter(d=>existsSync(d+'continuation.json')&&kappa(readFileSync(d+'continuation.json'))===evidence);
  assert.equal(matches.length,1);
  const history=read(matches[0]+'continuation.json');
  const origin=read(matches[0]+'recording.json')[file];
  const actual=files[file],linkedProgram=files[physical];
  const program=receipt.witness.grant?erase(linkedProgram):linkedProgram;
  assert.equal(digest(kappa,origin),history.artifacts[file]);
  assert.equal(history.modelKappa,receipt.modelKappa);
  const declaration='impl Sequence {\n';
  const importLine='include!("../'+physical+'");\n';
  assert.equal(actual.split(importLine).length,2);
  const resume=actual.replace(importLine,'');
  const section=origin.indexOf(declaration)+declaration.length;
  const next=origin.indexOf('\n    // Raw requests',section)+1;
  const begin=origin.indexOf('    fn generate(');
  const end=origin.indexOf('    fn predict(',begin);
  assert.ok(section<next&&next<begin&&begin<end);
  const extended=Object.hasOwn(domain.domain.graphs,'complete');
  const kept=extended?'':origin.slice(next,begin);
  const readout=domain.domain.readout;
  const stop=origin.indexOf('\n}\n',end)+3;
  if(readout){
    assert.ok(stop>end&&extended);
    assert.equal(resume,origin.slice(0,section-declaration.length)+origin.slice(stop));
  }else assert.equal(resume,origin.slice(0,section)+kept+origin.slice(end),'unverified caller edit');
  const extra=extended?origin.slice(next,begin):'';
  const originals=(origin.slice(section,next)+origin.slice(begin,end)+extra+(readout?origin.slice(end,stop-2):''))
    .replace(/^ +\/\/[^\n]*$/gm,'');
  const linked=lex(program);
  assert.deepEqual(linked,lex(declaration+originals+'}'),'changed region tokens');
  const proof={previous:history.artifacts[file],caller:digest(kappa,actual),
    projection:digest(kappa,linkedProgram),count:linked.length,resolution};
  if(receipt.witness.grant)proof.logical=digest(kappa,program);
  if(readout){
    const adapter='src/selection.rs',unit='.local/system/winner.rs';
    const old=readFileSync('checks/branch/selection.rs','utf8');
    assert.equal(digest(kappa,old),history.artifacts[adapter]);
    const [body]=old.match(/^pub fn winner\([^]*?^\}/m);
    assert.equal(files[adapter],old.replace(body,'include!("../'+unit+'");'));
    assert.deepEqual(lex(files[unit]),lex(body));
    proof.choice={prior:history.artifacts[adapter],adapter:digest(kappa,files[adapter]),
      unit:digest(kappa,files[unit]),count:lex(body).length};
    assert.equal(receipt.artifacts[unit],proof.choice.unit);
    assert.equal(receipt.artifacts[adapter],proof.choice.adapter);
  }
  assert.deepEqual(receipt.witness.frontier,proof);
  assert.equal(receipt.artifacts[physical],proof.projection);
  assert.equal(receipt.artifacts[file],proof.caller);
  return origin;
}

// Independent recognition grammar for the admitted target. The table maps
// one primitive at a time. Every operand must consume an actual subterm.
// No instruction or branch is inferred from the containing method's name.
const vocabulary={
  effect:{require:'assert!(@)',reserve:'@=@',position:'@=@',traverse:'@.traverse(@,@,@)',
    account:'report!("frontier {}..{} stages {} claims {} fills {}",@,@,@,@,@)',
    append:'@.extend_from_slice(@)',dispatch:'@.begin_work()',confirm:'@.confirm_work()',
    capture:'@.begin(@,@,@)',seal:'@.confirm(@,@,@,@)',retain:'@=@',extend:'@.push(@)'},
  sequence:{sequence:'Self{readout:@,states:@,history:@}'},
  'optional:row':{vacant:'None',visible:'@.then(||@)',readout:'@.readout',advance:'@.advance(@,@,@)',ready:'Some(@)'},
  'optional:token':{observe:'Self::predict(@,@,@,@,@)',result:'Some(@)'},
  'optional:view':{noView:'None',borrowed:'@.as_ref()'},
  'optional:reader':{inspect:'&@'},'optional:writer':{write:'&mut @'},
  'list:row':{lookup:'@.table(@,@)'},'list:row unused':{combine:'@.mix(@,@)'},
  'slice slice':{partition:'@.split_at(@)'},catalog:{catalog:'STAGES'},range:{interval:'@..@'},
  extent:{zero:'0',unit:'1',context:'CONTEXT',capacity:'context::batch()',difference:'@-@',add:'@+@',
    size:'@.len()',depth:'@.len()',length:'@.len()',claimed:'@.len()',fills:'@.fills',cursor:'@.position',
    minimum:'@.min(@)',checkedSum:'@.checked_add(@).unwrap()'},
  flag:{equal:'@==@',above:'@>@',before:'@<@',within:'@<=@',all:'@&&@',either:'@||@',
    negate:'!@',empty:'@.is_empty()',bound:'@.is_some()',group:'(@)'},
  states:{independent:'(@).map(|_|@).collect()'},state:{blank:'State::default()'},
  history:{history:'@.history',emptyHistory:'Vec::new()'},
  rate:{observeRate:'OBSERVE_WORKSPACE',advanceRate:'ADVANCE_WORKSPACE',select:'if @{ @ }else{ @ }'},
  bytes:{reservation:'@.reserve',quote:'@.saturating_mul(@)'},
  store:{database:'@.db',owner:'@.db'},grant:{embedding:'EMBED',head:'HEAD'},
  layerIndex:{global:'None'},weight:{parameter:'binding(@,@,@)'},port:{operand:'INPUT_EMBEDDING'},
  slice:{suffix:'&@[@..]'},multiplicity:{lanes:'STREAMS'},row:{repeat:'@.repeat(@)',last:'@.pop().unwrap()'},
  rowLease:{exclusiveRows:'&mut @'},claims:{claims:'@.claims'},receipt:{receipt:'@.receipt'},
  workspace:{open:'Frontier::new(@)'},tick:{now:'ticks()'},duration:{elapsed:'@-@'},
  frontier:{borrow:'&mut @'},layer:{layer:'Layer(@,@,@)'},rowView:{singleton:'&[@]'},
  ports:{ports:'HEAD_PORTS'},view:{necessary:'@.unwrap()'},output:{channel:'&mut @'}
};
const branches={
  failure:{error:'"context exhausted"'},'optional:extent':{remaining:'@.checked_sub(@)'},
  extent:{attempt:'@.ok_or(@)?',defaulted:'@.unwrap_or(@)',maximum:'@.max(@)',span:'@.len()',
    address:'@.cursor',entries:'@.len()'},
  'result:failure':{reject:'Err(@)',success:'Ok(@)'},pathSlot:{slot:'@.paths'},
  pathLease:{exclusive:'&mut @'},index:{acquire:'core::mem::take(@)'},
  flag:{starts:'@.starts_with(@)',different:'@!=@',hasToken:'@.is_some()',historyEmpty:'@.is_empty()',
    rooted:'@.starts_with(@)',finished:'@.is_none()'},
  historyRef:{viewHistory:'&@'},requestId:{request:'@.request'},
  bytes:{bytes:'@.bytes',charge:'@.history_charge',entryBytes:'Step::CHARGE',
    budget:'budget(@,@,@)',workspace:'context::position_workspace()'},
  'extent prefix prefix optional:view':{resolve:'@.resolve(@,@,@)'},
  effect:{reuse:'report!("CONTINUATION reused {} added {}",@,@)',increment:'@+=@',appendToken:'@.push(@)',
    replace:'@=@',contribute:'@+=@',detachedCount:'report!("READOUT resolved {}",@)',trim:'@.trim(@)',
    summary:'report!("DEPENDENCIES matched {} reconstructed {} detached {} entries {} bytes {}",@,@,@,@,@)',
    release:'@=@'},
  inputView:{cow:'alloc::borrow::Cow::Borrowed(@)'},'optional:token':{absent:'None',generate:'@.generate(@,@,@,@,@,@)'},
  'optional:prefix,view':{successor:'@.terminal(@,@,@)'},ownedInput:{edit:'@.to_mut()'},
  sequenceSlot:{target:'*@'},sequence:{fresh:'Sequence::new()'},archive:{archive:'@.archive'},
  indexRef:{inspectPaths:'&@'},slice:{prefixOf:'&@[..@]',remainder:'&@[@..]'},
  duration:{replayTicks:'@.replay_ticks'},journal:{record:'Recording{paths:@,tip:@,charge:@}'},
  indexMut:{lease:'&mut @'},'optional:prefix':{anchorIf:'@.then_some(@)'},
  recorder:{observeWrites:'&mut @'},'optional:recorder':{logged:'Some(@)',unlogged:'None'},
  outcome:{settled:'(@,@,@)'}
};
const observation={
  packet:{encode:'Packet::new(@)'},oneWeight:{weights:'[@]'},selection:{dense:'demand::Selection::DENSE'},
  packetRef:{packetRef:'&@'},packetGroup:{lanesOf:'&[@]'},'optional:group':{presentGroup:'Some(@)'},
  oneGroup:{demandList:'[@]'},operand:{plan:'@.plan(@,@,@)'},kernel:{kernel:'@.kernel()'},
  class:{kind:'@.class()'},counters:{accounting:'&mut @'},key:{coordinate:'@.key(@,@)'},
  extent:{demands:'@.demands',consumers:'@.consumers',rows:'@.rows',reduced:'@.reduced',
    cardinality:'@.len()',total:'@.count',vocabularySize:'lex::count()'},
  bytes:{required:'@.required_bytes',width:'@.len'},offset:{offset:'@.off'},
  operator:{operation:'Operator::Observation(@)'},keys:{coordinates:'&[@]'},
  score:{resolveOne:'@.resolve(@,@,@,@,@).pop().unwrap()',outcome:'reuse::Scores{count:@,@,@}'},
  'vector:f32':{evaluate:'@.evaluate(@,@).pop().unwrap()'},scores:{logitsRef:'&@'},
  token:{choose:'selection::winner(@)',selected:'@.winner',token:'@ as usize'},
  duration:{reductionTicks:'@.reduction_ticks'},results:{results:'vec![@]'},
  digest:{fingerprintOf:'@.digest'},hash:{hash:'blake3::Hash::from(@)'},hex:{hex:'@.to_hex()'},
  piece:{piece:'lex::piece(@)'},flag:{terminal:'lex::end(@)',unbound:'@.is_empty()'},
  effect:{addBytes:'@+=@',same:'assert_eq!(@,@)',send:'@(@)',valid:'@.expect("invalid vocabulary domain")',
    prediction:'report!("prediction {} token {} scores {} blake3:{} bytes {:?}",@,@,@,@,@)',
    requireBound:'assert!(@,"unbound control token {}",@)'},
  ordinal:{firstIndex:'0',ordinal:'@[@]'},cell:{resultCell:'[@]'},oneIndex:{writeCell:'&mut @'},
  validation:{indexed:'indexed(@,@)'}
};
for(const group of [branches,observation])for(const [type,ops] of Object.entries(group))Object.assign(vocabulary[type]??={},ops);
vocabulary.extent.replay='@.restore_path(@,@,@,@,@)';
const commonGrammar=new Map(Object.entries(vocabulary).flatMap(([type,ops])=>
  Object.entries(ops).map(([id,syntax])=>[id,{type,syntax}])));
const compact=code=>code.replace(/"[^"]*"|\s+/g,v=>v.startsWith('"')?v:'');

export function inspect(graphs,program,contract,bind,root,readout,rank){
  const grammar=new Map(commonGrammar);
  if(readout){
    grammar.set('scoreGrant',{type:'grant',syntax:readout.grant});
    grammar.set('scorePort',{type:'port',syntax:'INPUT_'+readout.port.toUpperCase()});
  }
  const methods=contract.custody?[...stages,'complete','infer']:stages;
  const src=program.split(/\n    (?:pub )?fn /);
  assert.equal(src.shift(),'impl Sequence {');
  const proof=[],ends=[];
  if(readout)methods.push('predict');
  assert.deepEqual(Object.keys(graphs).sort(),methods.toSorted());
  assert.equal(src.length,methods.length);
  if(readout){
    assert.ok(rank.startsWith('pub fn winner(')&&rank.endsWith('\n}\n'));
    src.push(rank.slice('pub fn '.length));
    methods.push('winner');
  }
  for(const [i,fragment] of src.entries()){
    const name=methods[i];
    assert.ok(fragment.startsWith(name+'('));
    const code=compact(fragment.slice(fragment.indexOf('{')+1,fragment.indexOf(name==='winner'?'\n}':'\n    }')));
    const lease=contract.custody?.owner===name?contract.custody:null;
    const held=phase=>JSON.stringify([lease.take,phase]);
    const phase=state=>lease&&state!==contract.entry[name]?JSON.parse(state)[1]:state;
    const move=(state,op)=>{
      if(lease&&op===lease.take){
        assert.equal(state,contract.entry[name]);
        return held(state);
      }
      if(lease&&op===lease.give){
        assert.equal(state,held(contract.entry[name]));
        return contract.entry[name];
      }
      if(!Object.hasOwn(contract.transitions,op))return state;
      const [before,after]=contract.transitions[op];
      assert.equal(state,lease?held(before):before);
      return lease?held(after):after;
    };
    const initial=contract.entry[name==='winner'?'predict':name];
    const final=contract.returns?.[name]??initial;
    let cursor=0,pending=null;
    const trace=[],events=[];
    const match=fragment=>{
      const pattern=compact(fragment);
      assert.ok(code.startsWith(pattern,cursor),'unmatched '+name+' token '+pattern+' at '+cursor);
      cursor+=pattern.length;
    };
    function term(value,authority){
      if(pending&&value===pending.bind){
        const {port,inputs,captures,graph,needs,offset}=pending;
        pending=null;
        assert.equal(port,'missing');
        assert.deepEqual(inputs,['f','inputs']);
        assert.deepEqual(captures,['op']);
        match('|'+inputs.join(',')+'|{');
        const partial=trace.splice(offset),start=events.length;
        const sub=scan(graph,authority,needs[0],'',null,authority,port);
        assert.ok(sub.closed);
        needs.push(sub.link);
        trace.push([port,'results',trace.splice(offset),events.splice(start)],...partial);
        return match('}');
      }
      if(typeof value==='string')return match(value);
      assert.ok(Array.isArray(value));
      const [op,...args]=value;
      if(op==='pair'){
        assert.equal(args.length,2);
        term(args[0],authority);match('.map(|v|(');term(args[1],authority);match(',v))');
        trace.push([op,'optional:prefix,view']);
        return;
      }
      assert.ok(grammar.has(op),'unknown primitive '+op);
      if(lease?.uses.includes(op))assert.equal(authority,held(phase(authority)),'missing path lease');
      if(op==='attempt')assert.equal(authority,contract.entry[name]);
      if(Object.hasOwn(contract.requires,op))assert.equal(phase(authority),contract.requires[op],
        'unauthorized primitive '+op);
      if(op==='outcome')assert.deepEqual(args.slice(1),['winner','digest']);
      const {type,syntax}=grammar.get(op);
      const parts=syntax.split('@');
      assert.equal(parts.length,args.length+1);
      match(parts[0]);
      args.forEach((v,n)=>{term(v,authority);match(parts[n+1])});
      trace.push([op,op==='select'&&trace.at(-1)[1]==='extent'?'extent':type]);
    }
    function scan(region,initial,origin,path,loop,expected=final,scope=name){
      const next=new Map();
      for(const [id,node] of Object.entries(region.nodes)){
        assert.ok(!next.has(node.prior),'forked effect');
        next.set(node.prior,id);
      }
      let last=null,state=initial,link=origin,closed=false;
      while(next.has(last)){
        assert.ok(!closed,'unreachable edge');
        const identifier=next.get(last);
        next.delete(last);
        const id=path+identifier,node=region.nodes[identifier],entry=state;
        const needs=[link];
        function child(block,label,iteration=loop){
          const sub=scan(block,state,link,id+'.'+label+'.',iteration,expected,scope);
          needs.push(sub.link);
          return sub;
        }
        if('value' in node){
          const variables=node.outputs;
          if(node.value[0]==='plan'){
            assert.deepEqual(variables,['op']);
            match('let [op]=');
          }else if(node.value[0]==='resolve'){
            assert.deepEqual(variables,['matched','tip','anchor','readout']);
            match('let paths::Resolution{matched,mut tip,live:mut anchor,readout}=');
          }else if(variables.length){
            match('let');
            if(variables.length>1)match('(');
            for(const [index,v] of variables.entries()){
              if(index)match(',');
              if(code.startsWith('mut',cursor))match('mut');
              match(v??'_');
            }
            if(variables.length>1)match(')');
            match('=');
          }
          if(node.demand)pending={...node.demand,needs,offset:trace.length};
          term(node.value,state);
          assert.equal(pending,null);
          match(';');
          if(Array.isArray(node.value))state=move(state,node.value[0]);
        }else if('wire' in node){
          assert.deepEqual(node.wire,{element:'f32',order:'little'});
          assert.equal(node.consume,'fingerprint');
          assert.equal(phase(state),contract.requires.fingerprint,'unauthorized primitive fingerprint');
          const {input,bind:bytes,output}=node;
          match('#[cfg(target_endian="little")] let '+bytes+'=unsafe {core::slice::from_raw_parts('+
            input+'.as_ptr().cast::<u8>(),core::mem::size_of_val('+input+'.as_slice()))};');
          match('#[cfg(target_endian="big")] let '+bytes+':Vec<u8>='+input+'.iter().flat_map(|v|v.to_le_bytes()).collect();');
          match('let '+output+'=*blake3::hash(&'+bytes+').as_bytes();');
          trace.push(['wire','wire:little','f32'],['fingerprint','digest']);
        }else if('update' in node){
          match(node.update+'=');term(node.successor,state);match(';');
          if(Array.isArray(node.successor))state=move(state,node.successor[0]);
        }else if('iterate' in node){
          match('while let Some(('+node.bind.join(',')+'))='+node.iterate+'{');
          const outcome=child(node.body,'each',{carrier:node.iterate,state});
          assert.ok(!outcome.closed&&outcome.state===state);
          assert.equal(node.body.nodes[node.body.root].update,node.iterate);
          match('}');
        }else if('leave' in node){
          assert.equal(node.leave,loop.carrier);
          assert.equal(state,loop.state);
          match('break');
          if(code[cursor]===';')match(';');
          closed=true;
        }else if('select' in node){
          match('if');term(node.select,state);match('{');
          const yes=child(node.yes,'yes');
          match('}');
          let no={state,closed:false};
          if(node.no){
            match('else{');no=child(node.no,'no');match('}');
          }
          if(!yes.closed&&!no.closed)assert.equal(yes.state,no.state);
          state=yes.closed?no.state:yes.state;
          closed=yes.closed&&no.closed;
        }else if('presence' in node){
          match('if let Some('+node.bind+')=');term(node.presence,state);match('{');
          assert.equal(child(node.branch,'present').state,state);
          match('}');
        }else if('project' in node){
          match('let Some('+node.bind+')=');term(node.project,state);match('else{');
          assert.ok(child(node.missing,'missing').closed);
          match('};');
        }else if('transform' in node){
          match('for '+node.coordinate+' in &mut '+node.transform+'{*'+node.coordinate+'=');
          term(node.result,state);match('}');
        }else if('recurrence' in node){
          match('loop{');
          const body=child(node.recurrence,'body');
          assert.ok(body.closed);
          assert.equal(body.state,state);
          match('}');
          closed=true;
        }else if('defined' in node){
          match('let '+node.defined+'='+node.defined+'?;');
          assert.equal(state,contract.entry[name]);
        }else if('again' in node){
          if(node.again==='direct')match('continue;');
          else assert.equal(node.again,'join');
          assert.equal(state,contract.entry[name]);
          closed=true;
        }else{
          if(path)match('return');
          term(node.observe,state);
          if(path)match(';');
          assert.equal(state,expected);
          closed=true;
        }
        const event=[id,last,entry,state,closed];
        events.push(event);
        link=bind('frontier.'+scope+'.'+id,{event,node},needs);
        last=identifier;
      }
      assert.equal(next.size,0);
      assert.equal(last,region.root);
      return {state,closed,link};
    }
    const end=scan(name==='winner'?readout.rank:graphs[name],initial,root,'');
    assert.ok(end.closed);
    assert.equal(cursor,code.length);
    proof.push([name,trace,events]);
    ends.push(end.link);
  }
  return {proof,ends};
}

export function frontierFlow(bind,kappa,decoder,plans,files,receipt){
  const {runtime,equivalence,relations}=decoder.execution;
  const rule=equivalence.substitutions.frontier;
  const {source,target,lifecycle,graphs}=rule.domain;
  recover(kappa,rule,files,receipt);
  if(equivalence.substitutions.grants)files={...files,[physical]:erase(files[physical])};
  const {sequence}=runtime;
  const {inputs,ports,plan}=plans[sequence.source];
  assert.deepEqual(relations.boundaries[source.grant],[relations.inputs[source.port]]);
  assert.equal(ports[0].role,relations.inputs[source.port]+'.weight');
  assert.deepEqual(plan.map(n=>JSON.parse(n.meaning).primitive),['lookup','repeat']);
  assert.equal(plan[0].select.indices,inputs[0].key);
  assert.deepEqual(plan[0].sources,[ports[0].key]);
  assert.deepEqual(plan[1].sources,[plan[0].key]);
  const origin=[inputs[0].key,ports[0].key,...plan.map(n=>[n.operation,n.key,n.type,n.axes])];
  const bindings=[origin,plans[sequence.observation].definition,plans[sequence.choice].definition];
  const {readout}=rule.domain;
  const rank=files['.local/system/winner.rs'];
  if(readout){
    const output=plans[sequence.observation],choice=plans[sequence.choice];
    const matrix=output.ports.at(-1),dot=output.plan.find(v=>v.key===output.definition);
    const source=output.plan.find(v=>v.key===dot.sources[1]);
    const [score]=choice.inputs,[index]=choice.plan;
    const scope=equivalence.substitutions.scope.domain;
    assert.ok(scope.activation.includes(readout.grant));
    assert.deepEqual(output.ports.slice(0,-1).map(p=>p.role),
      relations.boundaries[scope.boundaryGroups[target.group]].map(v=>v+'.weight'));
    assert.deepEqual(relations.boundaries[readout.grant],[relations.inputs[readout.port]]);
    assert.equal(matrix.role,relations.inputs[readout.port]+'.weight');
    assert.deepEqual([choice.inputs.length,choice.plan.length,source.axes.length,dot.axes.length,
      index.axes.length,score.axes.length],[1,1,1,1,1,1]);
    assert.deepEqual(matrix.axes,[...dot.reduction,...dot.axes]);
    assert.notEqual(matrix.axes[0],matrix.axes[1]);
    assert.deepEqual(dot.reduction,source.axes);
    assert.deepEqual(dot.sources,[matrix.key,source.key]);
    assert.deepEqual(index.sources,[score.key]);
    assert.equal(index.key,choice.definition);
    assert.deepEqual([dot.type,score.type],[source.type,source.type]);
    assert.deepEqual([dot.kind,score.kind,index.kind],['number','number','index']);
    assert.deepEqual([index.reduction,choice.ports,choice.successors,output.successors],[[],[],[],[]]);
    for(const [v,primitive] of [[dot,'dot'],[index,'argmax']]){
      assert.deepEqual(JSON.parse(v.meaning),{primitive,arithmetic:JSON.parse(dot.meaning).arithmetic,attrs:{}});
      assert.deepEqual([v.select,v.state],[null,[]]);
    }
    assert.deepEqual(readout.order,{relation:relations.rank,program:relations.rankProgram});
    bindings.push([matrix.key,source.key,dot.operation,dot.type,index.operation,index.type,readout.order]);
  }
  const entry=bind('frontier.domain',{lifecycle,bindings,source,target,rule:rule.evidence},
    ['continuity.frontier','walk.closed']);
  const {proof,ends}=inspect(graphs,files[physical],lifecycle,bind,entry,readout,rank);
  assert.equal(digest(kappa,JSON.stringify([bindings,proof,files[physical],...(readout?[rank]:[])])),rule.resolution);
  return bind('frontier.closed',receipt.witness.frontier,ends);
}
