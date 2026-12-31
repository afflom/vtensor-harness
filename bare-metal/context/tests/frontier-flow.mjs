// Independent inverse. Start from the actual caller, physical methods and
// accepted predecessor. No imports from either region or sequence compiler.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
const read=path=>JSON.parse(readFileSync(path));
const file='src/decode.rs',physical='.local/system/frontier.rs';
const methods=['new','advance','generate'];
const digest=(kappa,value)=>kappa(Buffer.from(value));

function lex(body){
  const units=body.match(/"[^"\n]*"|[A-Za-z0-9_]+|'_|::|->|<=|>=|==|!=|&&|\|\||\.\.|[^\s]/g);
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
  const actual=files[file],program=files[physical];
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
  assert.equal(resume.slice(0,section)+origin.slice(section,next)+
    resume.slice(section,section+begin-next)+origin.slice(begin,end)+resume.slice(section+begin-next),
    origin,'unverified caller edit');
  const originals=origin.slice(section,next).replace(/^    \/\/[^\n]*$/gm,'')+origin.slice(begin,end);
  const linked=lex(program);
  assert.deepEqual(linked,lex(declaration+originals+'}'),'changed region tokens');
  const proof={previous:history.artifacts[file],caller:digest(kappa,actual),
    projection:digest(kappa,program),count:linked.length,resolution};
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
const grammar=new Map(Object.entries(vocabulary).flatMap(([type,ops])=>
  Object.entries(ops).map(([id,syntax])=>[id,{type,syntax}])));
const compact=code=>code.replace(/"[^"]*"|\s+/g,v=>v.startsWith('"')?v:'');

export function inspect(graphs,program,contract,bind,root){
  const src=program.split(/\n    (?:pub )?fn /);
  assert.equal(src.shift(),'impl Sequence {');
  const proof=[],ends=[];
  assert.deepEqual(Object.keys(graphs).sort(),methods.toSorted());
  assert.equal(src.length,methods.length);
  for(const [i,fragment] of src.entries()){
    const name=methods[i];
    assert.ok(fragment.startsWith(name+'('));
    const code=compact(fragment.slice(fragment.indexOf('{')+1,fragment.indexOf('\n    }')));
    let cursor=0;
    const trace=[],events=[];
    const match=fragment=>{
      const pattern=compact(fragment);
      assert.ok(code.startsWith(pattern,cursor),'unmatched '+name+' token '+pattern+' at '+cursor);
      cursor+=pattern.length;
    };
    function term(value,authority){
      if(typeof value==='string')return match(value);
      assert.ok(Array.isArray(value));
      const [op,...args]=value;
      assert.ok(grammar.has(op),'unknown primitive');
      if(Object.hasOwn(contract.requires,op))assert.equal(authority,contract.requires[op],
        'unauthorized primitive '+op);
      const {type,syntax}=grammar.get(op);
      const parts=syntax.split('@');
      assert.equal(parts.length,args.length+1);
      match(parts[0]);
      args.forEach((v,n)=>{term(v,authority);match(parts[n+1])});
      trace.push([op,type]);
    }
    function scan(region,initial,origin,path){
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
        function child(block,label){
          const sub=scan(block,state,link,id+'.'+label+'.');
          needs.push(sub.link);
          return sub;
        }
        if('value' in node){
          const variables=node.outputs;
          if(variables.length){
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
          term(node.value,state);
          match(';');
          const op=node.value[0];
          if(Object.hasOwn(contract.transitions,op)){
            const [before,after]=contract.transitions[op];
            assert.equal(state,before);
            state=after;
          }
        }else if('update' in node){
          match(node.update+'=');term(node.successor,state);match(';');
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
          assert.equal(state,contract.entry[name]);
          closed=true;
        }
        const event=[id,last,entry,state,closed];
        events.push(event);
        link=bind('frontier.'+name+'.'+id,{event,node},needs);
        last=identifier;
      }
      assert.equal(next.size,0);
      assert.equal(last,region.root);
      return {state,closed,link};
    }
    const end=scan(graphs[name],contract.entry[name],root,'');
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
  const entry=bind('frontier.domain',{lifecycle,bindings,source,target,rule:rule.evidence},
    ['continuity.frontier','walk.closed']);
  const {proof,ends}=inspect(graphs,files[physical],lifecycle,bind,entry);
  assert.equal(digest(kappa,JSON.stringify([bindings,proof,files[physical]])),rule.resolution);
  return bind('frontier.closed',receipt.witness.frontier,ends);
}
