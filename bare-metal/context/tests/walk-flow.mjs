// Independent projection audit. The verifier consumes the linked Rust
// tokens and the admitted terms in lockstep. It has no emitter imports.
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';

const result={
  catalog:'stages',states:'states',tokens:'context history',rows:'delta scan rows',
  extent:'empty unit length stageCount stateCount rowCount next suffixOffset difference cardinality requested',
  interval:'interval',flag:'nonempty hasScan contains equal recurrent conditional',
  exclusive:'exclusive',tokenView:'tokens',rowView:'borrowed',phaseView:'phasesOf rotations',
  lease:'reborrow',coordinate:'coordinate number',host:'pair',frame:'stage',basis:'basis',
  phases:'domain none',prefix:'address origin',entry:'lookup',step:'step',database:'database',
  cursor:'position',index:'index',descriptor:'at',state:'cell',ports:'ports',frontier:'frontier',
  receipt:'receipt',counter:'omitted','rows rows':'project','extent token':'pending','index state':'aligned',
  effect:'seek publish advance observe replay condition require count same',branch:'when'
};
const types=new Map(Object.entries(result).flatMap(([type,ops])=>ops.split(' ').map(op=>[op,type])));

// Recognize the provider's concrete primitive vocabulary. A question mark
// consumes exactly one child, in order. No regex consumes a subexpression.
const shapes={
  stages:'STAGES',states:'?.states',history:'?.history',length:'?.len()',stageCount:'?.len()',
  stateCount:'?.len()',rowCount:'?.len()',next:'?+?',empty:'0',unit:'1',difference:'?-?',
  interval:'?..?',nonempty:'?!=0',cardinality:'usize::from(?)',suffixOffset:'?.checked_sub(?).unwrap()',
  hasScan:'?.iter().any(|s|!s.2)',aligned:'?.iter().zip(?)',pending:'?.iter().enumerate().skip(?)',
  exclusive:'&mut ?',tokens:'&?',rotations:'&?',borrowed:'&?',reborrow:'&mut *?',
  pair:'(?,?)',coordinate:'Some(?)',basis:'ATTENTION_THETA',domain:'Phase::domain(?,?)',
  none:'Vec::new()',origin:'paths::ROOT',require:'assert!(?)',same:'assert_eq!(?,?)',
  contains:'?.starts_with(?)',lookup:'?.get(?,?).expect("unbound predecessor")',step:'?.state',
  seek:'?=?',database:'?.db',position:'?.position',replay:'?.apply(?,?,?,?)',
  publish:'?.push(?)',address:'?.id',number:'?.1',index:'?.unwrap()',at:'?[?]',
  conditional:'?.1',recurrent:'?.2',rows:'?.hidden',context:'?.history',cell:'?.state',
  requested:'?.outputs',phasesOf:'?.phases',ports:'ATTENTION_PORTS',project:'?.mix(?,?)',
  delta:'?.recurrent(?,?,?)',scan:'?.attention(?,?,?,?,?)',frontier:'?.0',receipt:'?.receipt',
  omitted:'?.omitted',count:'?+=?',equal:'?==?',select:'if ?{?}else{?}'
};
const compact=s=>s.replace(/"[^"]*"|\s+/g,x=>x.startsWith('"')?x:'');
export function inspect(domain,sequence,source,bind,seed){
  const {axes,graphs,path,publish,rows}=domain;
  assert.deepEqual([axes,path,publish],[sequence.traversal,sequence.path,sequence.publish]);
  assert.deepEqual(rows,['select','last',['cardinality','predict'],['rowCount','hidden']]);
  const rules={...shapes,
    condition:'?.'+sequence.prelude+'(?,?,?)',
    observe:sequence.terminal.observe+'!(?,?)',advance:'let _='+sequence.terminal.advance+'!(?,?)'
  };
  const code=source.slice(0,source.indexOf('\nenum Change {'));
  const methods=code.split('\n    fn ').slice(1);
  assert.equal(methods.length,Object.keys(graphs).length);
  const ends=[],trace=[];
  for(const method of methods){
    const name=method.split(/[(<]/)[0],plan=graphs[name];
    const events=[];
    assert.ok(plan,'unbound physical method');
    const lines=method.split('\n    }');
    assert.equal(lines.length,2);
    const body=compact(lines[0].slice(method.indexOf('{')+1));
    const dependencies=new Map(),slots=new Map([['anchor','prefix'],['frame','frame']]);
    let at=0,count=0;
    function read(token){
      const t=compact(token);
      assert.ok(body.startsWith(t,at),'unexpected token in '+name+' at '+at+' expected '+t);
      at+=t.length;
    }
    let parents;
    function consume(node){
      if(typeof node==='string'){
        if(dependencies.has(node))parents.add(dependencies.get(node));
        read(node);
        return slots.get(node)??node;
      }
      const [op,...xs]=node;
      if(op==='support')return consume(rows);
      let form=rules[op];
      if(op==='stage'){
        const fields=['phases','hidden','state','history','outputs'];
        form='StageFrame{'+fields.map((f,i)=>xs[i]===f?'?':f+':?').join(',')+'}';
      }
      if(op==='product')form='('+xs.map(()=>'?').join(',')+')';
      if(op==='when')form='if ?{?;}'+(xs.length===3?'else{?;}':'');
      assert.equal(typeof form,'string');
      const parts=form.split('?');
      assert.equal(parts.length,xs.length+1);
      const children=[];
      read(parts[0]);
      for(const [i,child] of xs.entries()){
        children.push(consume(child));
        read(parts[i+1]);
      }
      let type=types.get(op);
      if(op==='select'){
        type=children[1];
        assert.equal(type,children[2]);
      }
      if(op==='product')type=children.join(' ');
      assert.ok(type);
      events.push([op,type]);
      return type;
    }
    let current=seed;
    function edge(value){
      current=bind('walk.'+name+'.'+(++count),value,[...parents]);
      parents=new Set([current]);
    }
    function check(block,carry){
      for(const spec of block.edges){
        parents=new Set([current]);
        if(!Array.isArray(spec)){
          const {domain,bind:keys,carry:state,body}=spec;
          const offset=events.length;
          if(state){
            read('let mut '+state[0]+'=');
            slots.set(state[0],consume(state[1]));
            read(';');
          }
          const initial=events.splice(offset);
          const [i,v]=keys;
          assert.equal(keys.length,2);
          read('for '+(domain[0]==='aligned'?'(&('+i+',_,_),'+v+')':'('+i+',&'+v+')')+' in ');
          const types=consume(domain).split(' ');
          events.push(...initial);
          read('{');
          edge({domain,keys,state});
          keys.forEach((key,j)=>{slots.set(key,types[j]);dependencies.set(key,current)});
          if(state)dependencies.set(state[0],current);
          check(body,state?.[0]);
          read('}');
          if(state)dependencies.set(state[0],current);
          continue;
        }
        const [binding,term]=spec;
        const keys=Array.isArray(binding)?binding:binding?[binding]:[];
        if(binding)read('let '+(keys.length===1?binding:'('+keys.join(',')+')')+'=');
        const output=consume(term);
        if(output!=='branch')read(';');
        edge(spec);
        keys.forEach((key,i)=>{slots.set(key,output.split(' ')[i]);dependencies.set(key,current)});
      }
      if(block.observe!==null){
        parents=new Set([current]);
        if(carry)read(carry+'=');
        consume(block.observe);
        if(carry)read(';');
        edge({carry:carry??null,observation:block.observe});
      }
    }
    check(plan);
    assert.equal(at,body.length,'unverified trailing operation');
    trace.push([name,events]);
    ends.push(current);
  }
  return {trace,ends,code};
}

export function walkFlow(bind,kappa,model,physical,receipt,planning){
  const {runtime,equivalence}=model.execution;
  const {relation,domain,resolution,evidence}=equivalence.substitutions.walk;
  assert.equal(relation,'ordered preimage');
  const file='.local/system/machine.rs',source=physical[file];
  const address=kappa(Buffer.from(source));
  assert.equal(receipt.artifacts[file],address);
  assert.deepEqual(planning.artifacts.machine,{address,bytes:Buffer.byteLength(source)});
  const prior=readdirSync('checks').map(d=>'checks/'+d+'/continuation.json')
    .filter(path=>existsSync(path)&&kappa(readFileSync(path))===evidence);
  assert.equal(prior.length,1);
  const original=JSON.parse(readFileSync(prior[0]));
  assert.equal(original.artifacts[file],address);
  assert.equal(original.modelKappa,receipt.modelKappa);
  const root=bind('walk.domain',{model:model.modelKappa,evidence,domain,relation},
    ['scope.linked','record.verified']);
  const {trace,ends,code}=inspect(domain,runtime.sequence,source,bind,root);
  assert.equal(kappa(Buffer.from(JSON.stringify([trace,code]))),resolution);
  return bind('walk.closed',{address,resolution,trace},ends);
}
