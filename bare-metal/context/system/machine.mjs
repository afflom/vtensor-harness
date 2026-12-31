import {resolveEffects} from './successors.mjs';
import {writers,guards,lowerWrites,layout} from './records.mjs';
import {validateTraversal} from './scope.mjs';
import {selection} from './selection.mjs';
// Lower the provider facets at link time. Never splice unchecked names from
// a receipt into source. The target exposes typed physical operations.
import assert from 'node:assert/strict';
import {meter} from './extent.mjs';
import {boardFiles} from './board.mjs';
import {scheduleFold} from './fold.mjs';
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
function changes(s,plan,relations) {
  const {side,variants:arms}=layout(plan);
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
  for(const product of [side,...arms]){
    const {key:name,columns,selector}=product;
    const vars=[],checks=[],names=[];
    for(const {field:key,shape:[type,n]} of columns){
      assert.ok(['f16','f32'].includes(type),'unsupported scalar');
      vars.push(key+':Vec<'+type+'>');
      checks.push('assert_eq!('+key+'.len(),'+width(n)+');');
      names.push(key);
    }
    prices[name]=columns.map(c=>charge(c.shape)).join('+');
    if(product===side)continue;
    variants.push(name+'{'+vars.join(',')+'}');
    verify.push('Change::'+name+'{'+names.join(',')+'}=>{assert_eq!(recurrent,'+selector+');'+
      checks.join('')+guards(product,relations)+'}');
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
            if conditional { result+=${prices[side.key]}; }
            result+=if recurrent { ${prices[arms[0].key]} } else { ${prices[arms[1].key]} };
            cursor+=1;
        }
        result
    };
    fn check(&self){
        assert_eq!(self.stages.len(),STAGES.len());
        assert_eq!(self.conditioning.len(),EMBEDDING_LAYERS.len());
        assert!(self.conditioning.iter().all(|v|v.len()==${width(side.columns[0].shape[1])}));
        for (&(i,_,recurrent),state) in STAGES.iter().zip(&self.stages){
            match state { ${verify.join(',')} }
        }
    }
}`;
}

function sequence(x,definitions,programs,traversal) {
  exact(x,'source observation choice intermediate terminal prelude steps traversal path publish');
  assert.deepEqual(x.traversal,['position','stage']);
  assert.deepEqual(x.path,['parent','token']);
  assert.equal(x.publish,'afterSuccess');
  const used=[x.source,x.prelude,...Object.keys(x.steps),x.observation,x.choice];
  assert.ok(used.every(name=>/^[a-z][a-z_0-9]*$/.test(name)));
  assert.deepEqual([...used].sort(),Object.keys(definitions).sort());
  validateTraversal(programs,x,traversal);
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

export function machine(x,relations,programs,projection,platform,domain,order,traversal,records) {
  exact(x,'sequence storage changes platform lexical successors mixture');
  assert.equal(x.platform,platform.modelKappa,'unbound platform');
  const plan=resolveEffects(x,projection.plans,records);

  return {
    mixture:scheduleFold(x.mixture,domain,order).source,
    machine:sequence(x.sequence,relations.definitions,programs,traversal)+'\n'+changes(x.storage,plan,relations)+'\n'+restoration(plan,relations)+'\n'+writers(plan),
    costs:accounting(x.storage)+'\n',
    partition:partition(x.lexical,relations.lexical,projection.language),
    ...boardFiles(platform,x.storage)
  };
}
function restoration(plan,relations){
  const {side,variants}=layout(plan);
  const emit=actions=>lowerWrites(actions,plan.effects,relations);
  const branches=variants.map(product=>{
    const intro='Change::'+product.key+'{'+product.fields.join(',')+'}=>{';
    const common=emit(product.actions);
    if(!product.branches.length)return intro+' '+common+' }';
    const conditions={compressed:'COMPRESSION[i]!=0'};
    const extra=product.branches.map(({when,suffix})=>{
      assert.ok(Object.hasOwn(conditions,when),'unsupported physical discriminator');
      return 'if '+conditions[when]+' { \n'+emit(suffix)+' }';
    });
    return intro+'\n                    '+[common,...extra].join('\n                    ')+'\n                }';
  });
  return `impl Step {
    fn apply(&self,f:&mut Frontier<'_>,states:&mut [State],pos:usize,remaining:usize){
        assert_eq!(states.len(),self.stages.len());
        let mut conditioning=self.conditioning.iter();
        for ((&(i,conditional,_),state),change) in STAGES.iter().zip(states).zip(&self.stages){
            if conditional {
                let ${side.fields[0]}=conditioning.next().unwrap();
                ${emit(side.actions)}
            }
            match change {
                ${branches.join('\n                ')}
            }
        }
        assert!(conditioning.next().is_none());
    }
}`;
}
