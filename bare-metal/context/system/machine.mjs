import {selection} from './selection.mjs';
// Lower the provider facets at link time. Never splice unchecked names from
// a receipt into source. The target exposes typed physical operations.
import assert from 'node:assert/strict';
import {meter} from './extent.mjs';
import {boardFiles} from './board.mjs';
import {lower} from './workloads.mjs';
import {partition} from './partition.mjs';

function exact(record,keys) {
  assert.deepEqual(Object.keys(record).sort(),keys.split(' ').sort(),'incomplete provider ABI');
}
function expression(term,scope,ops) {
  if(typeof term==='string'){
    assert.ok(Object.hasOwn(scope,term),'unknown operand '+term);
    return scope[term];
  }
  assert.ok(Array.isArray(term)&&term.length>=3,'invalid expression');
  const [op,...args]=term;
  assert.ok(Object.hasOwn(ops,op),'unknown operator');
  return args.map(arg=>expression(arg,scope,ops)).reduce(ops[op]);
}
const checked={mul:(a,b)=>'('+a+').checked_mul('+b+').unwrap()',
  add:(a,b)=>'('+a+').checked_add('+b+').unwrap()'};
const prices={mul:(a,b)=>'('+a+').saturating_mul('+b+')',
  add:(a,b)=>'('+a+').saturating_add('+b+')'};

export function accounting(s) {
  exact(s,'allocation alignment reserve retain cost summary measurement selection');
  assert.equal(s.allocation,'intervalComplement');
  assert.equal(s.alignment,'layout');
  assert.deepEqual([...s.reserve].sort(),['history','products','workspace']);
  const [op,benefit,restoration]=s.retain;
  assert.equal(s.retain.length,3);
  assert.equal(op,'gt');
  const a=expression(benefit,{elapsed:'elapsed',pages:'pages',page:'page'},prices);
  const b=expression(restoration,{bytes:'bytes',restore:'restore'},prices);
  const cost=expression(s.cost,{displaced:'displaced',single:'single',issue:'issue',requests:'requests'},checked);
  return meter(s.measurement)+'\n'+`#[inline] fn retain_value(elapsed:u128,pages:u128,page:u128,bytes:u128,restore:u128)->bool{
    pages>0 && restore>0 && ${a} > ${b}
}
#[inline] fn transfer_cost(displaced:u128,single:u128,issue:u128,requests:u128)->u128{
    ${cost}
}`+'\n'+selection(s.selection,s.cost);
}

// A single schema describes both the storage charge and the frame checked
// before publication. Empty arrays have no backing allocation.
function changes(s,events) {
  exact(events,'condition Delta Attention');
  const fields={condition:'value',Delta:'raw keys corrections decays',Attention:'row index'};
  const scope={one:'1usize',stages:'STAGES.len()',conditions:'EMBEDDING_LAYERS.len()',
    h:'H',streams:'STREAMS',groups:'GROUPS',d:'D',inner:'INNER',heads:'HEADS',
    kvPair:'context::ROW',indexWidth:'if COMPRESSION[i]==0 {0usize} else {ATTENTION_IDX}'};
  const width=t=>expression(t,scope,checked);
  const types=new Set(['paths::Node<Step>','paths::Rank','Change','V','f32']);
  const charge=([type,n])=>'allocation::<'+type+'>('+width(n)+')';
  const base=s.summary.map(pair=>{
    assert.equal(pair.length,2);
    assert.ok(types.delete(pair[0]),'invalid summary storage');
    return charge(pair);
  });
  assert.equal(types.size,0);
  const variants=[],verify=[],prices={};
  for(const [name,layout] of Object.entries(events)){
    exact(layout,fields[name]);
    const vars=[],checks=[],names=[];
    for(const [key,field] of Object.entries(layout)){
      assert.equal(field.length,2);
      const [type,n]=field;
      assert.equal(type,key==='row'?'f16':'f32','state precision mismatch');
      vars.push(key+':Vec<'+type+'>');
      checks.push('assert_eq!('+key+'.len(),'+width(n)+');');
      names.push(key);
    }
    prices[name]=Object.values(layout).map(charge).join('+');
    if(name==='condition')continue;
    variants.push(name+'{'+vars.join(',')+'}');
    const delta=name==='Delta';
    verify.push('Change::'+name+'{'+names.join(',')+'}=>{assert_eq!(recurrent,'+delta+');'+checks.join('')+
      (delta?'assert_eq!(binding(CHECK_DELTA,Some(i),INPUT_RECURRENCE_KERNEL).n,KERNEL);':'')+'}');
  }
  const reserve={workspace:'reserved',products:'db.products.charged',history:'history'};
  return `enum Change { ${variants.join(',')} }
const fn allocation<T>(n:usize)->usize {
    if n==0 {return 0}
    crate::platform::region(n*size_of::<T>(),core::mem::align_of::<T>())
}
fn budget(db:&Store,reserved:usize,history:usize)->usize{
    db.arena.discretionary()${s.reserve.map(k=>'.saturating_sub('+reserve[k]+')').join('')}
}
impl Step {
    const CHARGE:usize={
        let mut result=${base.join('+')};
        let mut cursor=0;
        while cursor<STAGES.len(){
            let (i,conditional,recurrent)=STAGES[cursor];
            if conditional { result+=${prices.condition}; }
            result+=if recurrent { ${prices.Delta} } else { ${prices.Attention} };
            cursor+=1;
        }
        result
    };
    fn check(&self){
        assert_eq!(self.stages.len(),STAGES.len());
        assert_eq!(self.conditioning.len(),EMBEDDING_LAYERS.len());
        assert!(self.conditioning.iter().all(|v|v.len()==${width(events.condition.value[1])}));
        for (&(i,_,recurrent),state) in STAGES.iter().zip(&self.stages){
            match state { ${verify.join(',')} }
        }
    }
}`;
}

function sequence(x,definitions,programs) {
  exact(x,'source observation choice intermediate terminal prelude steps traversal path publish');
  assert.deepEqual(x.traversal,['position','stage']);
  assert.deepEqual(x.path,['parent','token']);
  assert.equal(x.publish,'afterSuccess');
  assert.deepEqual(x.steps,{recurrent:'Delta',attention:'Attention',indexed:'Attention'});
  const used=[x.source,x.prelude,...Object.keys(x.steps),x.observation,x.choice];
  assert.deepEqual(used,['input','condition','recurrent','attention','indexed','readout','winner']);
  assert.deepEqual([...used].sort(),Object.keys(definitions).sort());
  exact(x.terminal,'advance observe');
  for(const key of [x.intermediate,...Object.values(x.terminal)]) {
    assert.ok(programs.has(key)&&['state_only','stage_output'].includes(key),'missing observation');
  }
  assert.equal(x.intermediate,'stage_output');
  assert.equal(x.terminal.observe,'stage_output');
  assert.equal(x.terminal.advance,'state_only');
  return `impl Sequence {
    fn traverse(&mut self,f:&mut Frontier<'_>,hidden:&mut [V],predict:bool){
        assert_eq!(self.states.len(),STAGES.len());
        let phases=if STAGES.iter().any(|s|!s.2){
            Phase::domain(ATTENTION_THETA,self.history.len()-hidden.len()..self.history.len())
        }else{Vec::new()};
        for (&(i,_,_),state) in STAGES.iter().zip(&mut self.states){
            let last=i+1==STAGES.len();
            let outputs=if last {usize::from(predict)} else {hidden.len()};
            let frame=StageFrame{phases:&phases,hidden,state,history:&self.history,outputs};
            let host=(&mut *f,Some(i));
            if outputs!=0 { ${x.intermediate}!(host,frame); }
            else { let _=${x.terminal.advance}!(host,frame); }
        }
    }
    fn restore_path(&mut self, f:&mut Frontier<'_>, paths:&paths::Paths<Step>,
        input:&[usize],anchor:paths::Prefix,tip:paths::Prefix)->usize{
        let first=self.history.len();
        assert!(input.starts_with(&self.history));
        let mut parent=if first==0 { paths::ROOT } else { anchor };
        for (pos,&token) in input.iter().enumerate().skip(first){
            let node=paths.get(parent,token).expect("unbound predecessor");
            f.db.position=pos;
            node.state.apply(f,&mut self.states,pos,input.len()-pos);
            self.history.push(token);
            parent=node.id;
        }
        assert_eq!(parent,tip);
        input.len()-first
    }
}
impl Layer<'_, '_> {
    fn prepare_attention<'a>(&mut self,frame:StageFrame<'a>)->(StageFrame<'a>,Vec<V>,Vec<V>){
        if STAGES[self.1.unwrap()].1 { self.${x.prelude}(frame.hidden,frame.history,frame.state); }
        let (x,gates)=self.mix(frame.hidden,ATTENTION_PORTS);
        (frame,x,gates)
    }
    fn advance_state<'a>(&mut self,frame:StageFrame<'a>,x:Vec<V>)->(StageFrame<'a>,Vec<V>){
        let skip=frame.hidden.len().checked_sub(frame.outputs).unwrap();
        let ys=if STAGES[self.1.unwrap()].2 {
            self.recurrent(&x,frame.state,skip)
        }else{
            self.attention(&x,frame.state,frame.history.len()-frame.hidden.len(),skip,frame.phases)
        };
        assert_eq!(ys.len(),frame.outputs);
        self.0.db.receipt.omitted+=skip;
        (frame,ys)
    }
}`;
}

export function machine(x,relations,programs,projection,platform) {
  exact(x,'sequence storage changes platform lexical successors mixture');
  assert.equal(x.platform,platform.modelKappa,'unbound platform');
  return {
    mixture:mixture(x.mixture),
    machine:sequence(x.sequence,relations.definitions,programs)+'\n'+changes(x.storage,x.changes)+'\n'+restoration(x,projection.plans)+'\n',
    costs:accounting(x.storage)+'\n',
    partition:partition(x.lexical,relations.lexical,projection.language),
    ...boardFiles(platform,x.storage)
  };
}
// Lower only declared successor writes. The order is inherited from the
// addressed program and each state input must have a single producer.
function restoration(spec,plans){
  const bindings={
    tokenHistory:[[],()=>''],
    shift:[['value'],v=>'remember(&mut state.ple,'+v+',(EMBEDDING_KERNEL-1)*EMBEDDING_NGRAM,remaining);'],
    delta:[['keys','decays','corrections'],(...args)=>'restore_delta(f,state,'+args.join(',')+');'],
    append:[['row'],v=>'assert_eq!(state.kv.count,pos);let (k,v)='+v+'.split_at(context::KV);state.kv.push(COMPRESSION[i].max(1),k,v);'],
    poolKeys:[['index'],v=>'Layer(f,Some(i),RESTORE).visible('+v+',None,state,pos,false,&[]);']
  };
  const kernel={shift:[['raw'],v=>'remember(&mut state.history,'+v+',KERNEL-1,remaining);']};
  const coupled=Object.keys(plans).filter(k=>plans[k].successors.length);
  assert.deepEqual(Object.keys(spec.successors).sort(),coupled.sort());
  function compile(name){
    const program=plans[name],contract=spec.successors[name];
    const inputs=new Set(),effects=new Set(),fields=new Set(),statements=[];
    for(const {step,input} of program.successors){
      assert.ok(program.inputs[input]&&!inputs.has(input),'duplicate state write');
      inputs.add(input);
      const op=JSON.parse(program.plan[step].meaning).primitive;
      assert.ok(Object.hasOwn(contract,op)&&!effects.has(op),'unbound successor');
      effects.add(op);
      const [args,emit]=name==='recurrent'&&op==='shift'?kernel.shift:bindings[op];
      assert.deepEqual(contract[op],args,'wrong effect inputs');
      for(const f of args){
        assert.ok(!fields.has(f),'duplicate operand');
        fields.add(f);
      }
      statements.push(emit(...args));
    }
    assert.equal(effects.size,Object.keys(contract).length);
    const variant=name==='condition'?name:spec.sequence.steps[name];
    const required=Object.keys(spec.changes[variant]).filter(f=>name!=='attention'||f!=='index');
    assert.deepEqual([...fields].sort(),required.sort(),'unconsumed transition payload');
    return statements.join('\n');
  }
  const ordinary=compile('attention'),full=compile('indexed');
  assert.ok(full.startsWith(ordinary),'inconsistent shared state');
  return `impl Step {
    fn apply(&self,f:&mut Frontier<'_>,states:&mut [State],pos:usize,remaining:usize){
        assert_eq!(states.len(),self.stages.len());
        let mut conditioning=self.conditioning.iter();
        for ((&(i,conditional,_),state),change) in STAGES.iter().zip(states).zip(&self.stages){
            if conditional {
                let value=conditioning.next().unwrap();
                ${compile('condition')}
            }
            match change {
                Change::Delta{raw,keys,decays,corrections}=>{ ${compile('recurrent')} }
                Change::Attention{row,index}=>{
                    ${ordinary}
                    if COMPRESSION[i]!=0 { ${full.slice(ordinary.length)} }
                }
            }
        }
        assert!(conditioning.next().is_none());
    }
}`;
}

// Per-position activation packets are borrowed. A projection result or
// selection belongs to a single consumer. Use the workload linker to
// establish the order and lifetimes before any physical scheduling.
function mixture(program){
  const operations={
    project_routes:{args:['packets'],returns:['logits','gate']},
    select_experts:{args:['logits'],returns:['routes','gains']},
    selected_products:{args:['packets','routes'],returns:['routed']},
    shared_products:{args:['packets'],returns:['shared']},
    combine_experts:{args:['routed','gains','shared','gate'],returns:['output']}
  };
  const types=[...new Set(Object.values(operations).flatMap(o=>[...o.args,...o.returns]))];
  const plans=lower(program,{operations,types,copy:['packets']});
  assert.deepEqual([...plans.keys()],['mixture']);
  const entry=plans.get('mixture');
  assert.deepEqual(entry.inputs,['packets']);
  assert.equal(entry.root,'output');
  assert.deepEqual([...entry.calls].sort(),Object.keys(operations).sort(),'incomplete expert operation');
  // The checked linear graph gives the routed value and gains exactly
  // one common consumer. Move the gains edge to the producer and replace
  // its private value by the prefix carry. Recheck ownership and liveness.
  const fused=structuredClone(program);
  const producer=fused.nodes.find(n=>n[1]==='selected_products');
  const consumer=fused.nodes.find(n=>n[1]==='combine_experts');
  assert.equal(consumer[2],producer[0][0]);
  producer.push(...consumer.splice(3,1));
  operations.selected_products.args.push('gains');
  operations.selected_products.returns=['carry'];
  operations.combine_experts.args=['carry','shared','gate'];
  const scheduled=lower(fused,{operations,types:[...types,'carry'],copy:['packets']}).get('mixture');
  assert.deepEqual(scheduled.calls,entry.calls,'changed physical issue order');
  return 'macro_rules! mixture'+scheduled.source;
}
