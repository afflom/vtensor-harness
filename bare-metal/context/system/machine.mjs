import {resolveEffects} from './successors.mjs';
import {writers,guards,lowerWrites,layout} from './records.mjs';
import {walk} from './walk.mjs';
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

export function machine(x,relations,programs,projection,platform,domain,order,traversal,records,domainWalk) {
  exact(x,'sequence storage changes platform lexical successors mixture');
  assert.equal(x.platform,platform.modelKappa,'unbound platform');
  exact(x.sequence,'source observation choice intermediate terminal prelude steps traversal path publish');
  const plan=resolveEffects(x,projection.plans,records);

  return {
    mixture:scheduleFold(x.mixture,domain,order).source,
    machine:walk(x.sequence,relations.definitions,programs,traversal,domainWalk).source+'\n'+changes(x.storage,plan,relations)+'\n'+restoration(plan,relations)+'\n'+writers(plan),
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
