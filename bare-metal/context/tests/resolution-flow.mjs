// Audit the actual linked implementation, independently of the region
// compiler and the product ABI. No operation is recovered from a digest.
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';

const adapter='src/products.rs',module='.local/system/resolution.rs';
const read=file=>readFileSync(file,'utf8');
const methods=['drop','product_budget','contract','resolve','projection','evaluate','checked'];
const parts=source=>source.match(/^\s{4}(?:pub )?fn [a-z_]+[<(][^]*?^    }$/gm);
function lex(body){
  const tokens=body.replace(/\/\/[^\n]*/g,'').match(/'_|[a-zA-Z_]\w*|[0-9]+|::|->|=>|&&|==|\+=|\.\.|\S/g);
  return tokens.filter((x,i)=>!(x===','&&[')', '}'].includes(tokens[i+1])));
}

export function recoverProducts(kappa,rule,files,receipt){
  const paths=readdirSync('checks').map(x=>'checks/'+x+'/continuation.json')
    .filter(p=>existsSync(p)&&kappa(readFileSync(p))===rule.evidence);
  assert.equal(paths.length,1);
  const original=JSON.parse(read(paths[0]));
  assert.equal(original.modelKappa,receipt.modelKappa);
  const body=read(paths[0].replace('continuation.json','products.rs'));
  const hash=s=>kappa(Buffer.from(s));
  assert.equal(hash(body),original.artifacts[adapter]);
  // Recover the prior source by boundaries, separately from the
  // production substitution's per-method extraction.
  const drop=body.indexOf("impl Drop for Frontier<'_> {");
  const inherent=body.indexOf("impl<'a> Frontier<'a> {",drop);
  const constructor=body.indexOf('    fn new(db:',inherent);
  const issue=body.indexOf('    fn contract(',constructor);
  const close=body.indexOf('\n}\n\ninclude!("projection.rs");',issue)+1;
  assert.ok(0<drop&&drop<inherent&&inherent<constructor&&constructor<issue&&issue<close);
  const previous=body.slice(drop,inherent)+"impl Frontier<'_> {\n"+
    body.slice(body.indexOf('\n',inherent)+1,constructor)+body.slice(issue,close)+'}\n';
  assert.equal(files[adapter],body.slice(0,drop)+'include!("../'+module+'");\n'+
    body.slice(inherent,body.indexOf('\n',inherent)+1)+body.slice(constructor,issue)+body.slice(close));
  const tokens=lex(files[module]);
  assert.deepEqual(tokens,lex(previous),'product token mismatch');
  const proof={prior:hash(body),adapter:hash(files[adapter]),unit:hash(files[module]),
    resolution:rule.resolution,count:tokens.length};
  assert.equal(receipt.artifacts[module],proof.unit);
  assert.equal(receipt.artifacts[adapter],proof.adapter);
  assert.deepEqual(receipt.witness.products,proof);
  return proof;
}

// Each entry recognizes one typed subexpression. The physical operands
// must occur in the declared order, including within conditional closures.
const forms={
  store:{store:'@.db',lease:'&mut *@'},counters:{counters:'@.receipt',charge:'&mut @'},
  pool:{pool:'@.products'},arena:{space:'@.arena'},price:{provider:'@.price'},
  bytes:{discretionary:'@.discretionary()',reserve:'@.reserve',history:'@.history_charge',
    debit:'@.saturating_sub(@)',available:'@.product_budget()',size:'@.len',required:'@.required_bytes',
    issue:'@*@',skipped:'@.skipped_bytes',transported:'@.streamed_bytes'},
  weight:{parameter:'@.weight'},offset:{offset:'@.off'},operator:{matrix:'Operator::Matrix(@)'},
  extent:{rows:'@.rows',requests:'@.demands',consumers:'@.consumers',count:'@.len()',reused:'@.reused',
    mixtures:'@.mixtures',known:'@.len()',minus:'@-@',zero:'0',unit:'1',deref:'*@',next:'@+@',
    length:'@.len()',height:'@.rows()',retained:'@.retained',projections:'@.projections',vectorLength:'@.len()'},
  effect:{settle:'@.settle(@)',release:'@.settle()',increase:'@+=@',accumulate:'@+=@',
    append:'@.push(@)',extend:'@.extend_from_slice(@)',requireExtent:'assert_eq!(@,@)',
    checkRows:'assert_eq!(@,@)',require:'assert!(@)'},
  flag:{composing:'@.composing',contains:'@.contains(@)',none:'@.is_empty()',worth:'@.worth(@,@)',
    retain:'@.retain(@,@,@,@,@,@)',at:'@.is_some_and(@)',ended:'@.is_none()',finished:'@.is_none()',
    both:'@&&@',finite:'@.is_finite()',every:'@.all(@)',all:'@.all(@)',equal:'@==@'},
  vectors:{evaluate:'@.evaluate(@,@)',resolve:'@.resolve(@,@,@,@,@)',apply:'@.execute(@,@)',
    checked:'Self::checked(@,@)'},
  hits:{empty:'Vec::new()'},iter:{keys:'@.iter()'},'each:extent,&key':{enumerate:'@.enumerate()'},
  'optional:value':{lookup:'@.get::<T>(@,@)',pull:'@.next()'},entry:{entry:'(@,@)',entryValue:'@.unwrap()'},
  entries:{consume:'@.into_iter()'},items:{project:'@.map(@)',iterator:'@.into_iter()',reorder:'@.map(@)'},
  results:{collect:'@.collect()',execute:'@(@,@)'},buffer:{storage:'Vec::with_capacity(@)'},
  'each:address,valueRef':{entries:'&@'},keys:{interval:'&@[@..@]',suffix:'&@[@..]',view:'&@'},
  ticks:{stream:'@.stream',elapsed:'@-@',group:'(@)',amortize:'@/@'},divisor:{cardinality:'@ as u64'},
  'each:&key,valueRef':{pair:'@.zip(@)'},resultRef:{read:'&@'},cursor:{cursor:'@.peekable()'},
  coordinates:{positions:'@..@',range:'(@)'},maybeEntry:{peek:'@.peek()'},nextEntry:{advance:'@.next()'},
  value:{item:'@.unwrap()',result:'@.1'},'weight extent':{unpack:'@'},
  projection:{connection:'projection::Projection{db:@,weight:@,through:@,consumers:@}',acquire:'Self::projection(@,@,@)'},
  program:{kernel:'@.kernel()'},vectorIter:{vectors:'@.iter()'},floatIter:{floats:'@.iter()'}
};
const grammar=new Map(Object.entries(forms).flatMap(([type,nodes])=>
  Object.entries(nodes).map(([name,syntax])=>[name,{type,syntax}])));
const functions={
  derive:['function','|f,p|{','}', ['f','p']],discardIndex:['component','|(_,v)|','',[null,'v']],
  quote:['pricing','|size,ticks|{','}',['size','ticks']],indexed:['test','|(index,_)|','',['index',null]],
  restore:['pick','|i|{','}',['i']],verify:['scalarTest','|f|','',['f']],inspect:['rowTest','|v|','',['v']]
};
const compact=s=>s.replace(/\s/g,'');
const variants={matrix:'Operator::Matrix(_)',observation:'Operator::Observation(_)',mixture:'Operator::Mixture(_)'};

export function inspectProducts(domain,source,bind,root){
  const calls={available:'product_budget',evaluate:'evaluate',acquire:'projection',resolve:'resolve',checked:'checked'};
  return inspectRegions(domain,source,bind,root,{methods,calls,functions,grammar,prefix:'product',variants,
    references:{enumerate:1,pair:0}});
}

// A second reader reconstructs the lexical execution trace. Its grammar
// is supplied by the audited interface, never by the runtime compiler.
export function inspectRegions(domain,source,bind,root,language){
  const {methods,calls,functions,grammar,prefix,variants,references,preamble={}}=language;
  const {graphs,authority}=domain;
  assert.deepEqual(Object.keys(graphs).sort(),methods.toSorted());
  const bodies=parts(source);
  assert.equal(bodies.length,methods.length);
  const names=new Map(),ends=[],proof=[];
  // Bind the signatures before resolving references between method bodies.
  for(const [i,body] of bodies.entries()){
    const [,name]=body.match(/^    (?:pub )?fn (\w+)[<(]/);
    assert.equal(name,methods[i]);
    names.set(name,bind(prefix+'.signature.'+name,body.slice(0,body.indexOf('{')),[root]));
  }
  for(const [i,body] of bodies.entries()){
    const name=methods[i];
    const trace=[],events=[];
    const text=compact(body.slice(body.indexOf('{')+1,body.lastIndexOf('}')));
    let cursor=0;
    const match=expected=>{
      const chunk=compact(expected);
      assert.ok(text.startsWith(chunk,cursor),'unmatched '+name+' fragment '+chunk+' at '+cursor);
      cursor+=chunk.length;
    };
    if(Object.hasOwn(preamble,name))match(preamble[name]);
    const contract=authority[name];
    const entry=contract?.entry??'bound',exit=contract?.exit??'bound';
    let state=entry;
    function term(expr){
      if(typeof expr==='string'){
        assert.match(expr,/^[a-z][a-z_0-9]*$/);
        return match(expr);
      }
      const [op,...args]=expr;
      let result;
      if(Object.hasOwn(functions,op)){
        const [type,begin,end,parameters]=functions[op];
        assert.equal(args.length,2);
        assert.deepEqual(args[0],parameters);
        match(begin);term(args[1]);match(end);
        result=type;
      }else if(op==='select'){
        assert.equal(args.length,3);
        match('if');term(args[0]);match('{');term(args[1]);
        const type=trace.at(-1)[1];
        match('}else{');term(args[2]);match('}');
        assert.equal(trace.at(-1)[1],type);
        result=type;
      }else{
        assert.ok(grammar.has(op),'unknown product operation '+op);
        const {type,syntax}=grammar.get(op);
        let tokens=syntax;
        if(op==='connection'){
          assert.deepEqual(args,['db','w','through','consumers']);
          tokens='projection::Projection{@,weight:@,@,@}';
        }
        const sequence=tokens.split('@');
        assert.equal(sequence.length,args.length+1,'arity '+op);
        match(sequence[0]);
        for(const [j,part] of args.entries()){
          term(part);
          match(sequence[j+1]);
        }
        result=type;
      }
      const change=contract?.steps[op];
      if(change){
        assert.equal(state,change[0],'physical effect outside phase '+op);
        state=change[1];
      }
      trace.push([op,result]);
    }
    function pattern(value,bindings){
      const op=Array.isArray(value)?value[0]:value;
      const names=(Array.isArray(bindings)?bindings:[bindings]).map((name,i)=>
        (references[op]===i?'&':'')+(name??'_'));
      return names.length===1?names[0]:'('+names.join(',')+')';
    }
    function readBlock(block,path,first){
      const pending=new Set(Object.keys(block.nodes));
      let last=null,link=first,closed=false;
      while(pending.size){
        assert.ok(!closed);
        const ready=[...pending].filter(k=>block.nodes[k].prior===last);
        assert.equal(ready.length,1,'ambiguous dependency');
        const [k]=ready;
        const id=path+k,node=block.nodes[k],from=state,mark=trace.length;
        const needs=new Set([link]);
        function child(part,suffix){
          const branch=readBlock(part,id+'.'+suffix+'.',link);
          needs.add(branch.link);
          assert.equal(state,from,'unbalanced branch');
          return branch;
        }
        if('value' in node){
          if(node.outputs.length){
            match('let');
            if(text.startsWith('mut',cursor))match('mut');
            if(node.value[0]==='unpack'){
              assert.deepEqual(node.outputs,['w','through']);
              match('Operand{weight:w,through}');
            }else if(node.outputs.length>1){
              match('('+node.outputs.map(n=>n??'_').join(',')+')');
            }else{
              assert.equal(node.outputs.length,1);
              match(node.outputs[0]);
            }
            match('=');
          }
          term(node.value);
          match(';');
        }else if('select' in node){
          match('if');term(node.select);match('{');
          const yes=child(node.yes,'yes');
          match('}');
          if(node.no){
            match('else{');
            const no=child(node.no,'no');
            match('}');
            closed=yes.closed&&no.closed;
          }
        }else if('each' in node){
          match('for'+pattern(node.each,node.bind)+'in');term(node.each);match('{');
          assert.equal(child(node.body,'each').closed,false);
          match('}');
        }else if('partition' in node){
          match('let '+node.bind+'=match');term(node.partition);match('{');
          const tags=new Set(Object.keys(variants));
          for(const arm of node.variants){
            assert.ok(tags.delete(arm.tag),'invalid variant');
            match(variants[arm.tag]+'('+(arm.bind??'_')+')=>');
            const grouped=text[cursor]==='{';
            if(grouped)match('{');
            assert.ok(child(arm.body,arm.tag).closed);
            if(grouped)match('}');
            match(',');
          }
          assert.equal(tags.size,0);
          match('};');
        }else if('withdraw' in node){
          match('while');term(node.while);
          match('{let &'+pattern(node.withdraw,node.bind)+'=');
          const start=cursor;
          term(node.withdraw);
          const receiver=text.slice(start,cursor);
          match('.first().unwrap();if');
          term(node.until);
          match('{break;}'+receiver+'.pop_first();');
          assert.ok(!child(node.body,'consume').closed);
          match('}');
        }else if('drain' in node){
          match('while');term(node.while);
          const names=node.bind.map(x=>x??'_');
          const pair='('+names.join(',')+')';
          const pattern=language.wrapper===false?pair:'Reverse('+pair+')';
          match('{let '+pattern+'='+node.drain+'.pop().unwrap();');
          assert.ok(!child(node.body,'consume').closed);
          match('}');
        }else if('finish' in node){
          assert.equal(node.finish,true);
          if(path)match('return;');
          assert.equal(state,exit);
          closed=true;
        }else if('presence' in node){
          match('if let Some('+pattern(node.presence,node.bind)+')=');term(node.presence);match('{');
          const present=child(node.branch,'present');
          match('}');
          if(node.absent){
            match('else{');
            const absent=child(node.absent,'absent');
            closed=present.closed&&absent.closed;
            match('}');
          }
        }else if('project' in node){
          match('let Some('+pattern(node.project,node.bind)+')=');
          term(node.project);
          match('else{');
          assert.ok(child(node.missing,'missing').closed);
          match('};');
        }else if('cases' in node){
          match('match');term(node.cases);match('{');
          const tags=new Set(Object.keys(variants));
          for(const arm of node.variants){
            match(arm.tags.map(k=>{
              assert.ok(tags.delete(k),'unsupported or repeated variant');
              return variants[k];
            }).join('|')+'=>');
            term(arm.effect);match(',');
          }
          assert.equal(tags.size,0);
          match('}');
        }else if('join' in node){
          match('let '+node.bind+'=if');term(node.join);match('{');
          assert.ok(child(node.yes,'yes').closed);
          match('}else{');
          assert.ok(child(node.no,'no').closed);
          match('};');
        }else if('update' in node){
          match(node.update+'=');term(node.successor);match(';');
        }else if('yield' in node){
          term(node.yield);
          closed=true;
        }else{
          if(path)match('return');
          term(node.observe);
          if(path||name==='drop')match(';');
          assert.equal(state,exit);
          closed=true;
        }
        const event=[id,last,from,state,closed];
        events.push(event);
        const terms=trace.slice(mark);
        for(const [op] of terms)if(Object.hasOwn(calls,op))needs.add(names.get(calls[op]));
        link=bind(prefix+'.'+name+'.'+id,{event,node,terms},[...needs]);
        pending.delete(k);
        last=k;
      }
      assert.equal(last,block.root);
      return {closed,link};
    }
    const last=readBlock(graphs[name],'',names.get(name));
    assert.ok(last.closed);
    assert.equal(cursor,text.length);
    proof.push([name,trace,events]);
    ends.push(last.link);
  }
  return {proof,ends};
}

export function productFlow(bind,kappa,decoder,files,receipt){
  const rule=decoder.execution.equivalence.substitutions.products;
  assert.equal(rule.relation,'ordered demand');
  const witness=recoverProducts(kappa,rule,files,receipt);
  const root=bind('product.domain',{authority:rule.domain.authority,evidence:rule.evidence},
    ['continuity.products','frontier.closed']);
  const {proof,ends}=inspectProducts(rule.domain,files[module],bind,root);
  assert.equal(kappa(Buffer.from(JSON.stringify([proof,files[module]]))),rule.resolution);
  return bind('product.closed',witness,ends);
}
