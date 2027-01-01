// A lane may own many dynamically discovered intervals. The borrowed
// operation depends on the lane but not the interval. Its support gives
// the earliest legal binding and the join gives the last valid use.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const load=file=>import(pathToFileURL(resolve(process.env.HARNESS||'../..',file)));
const {identity}=await load('src/prism/intent.mjs');
const {demand,residence}=await load('prism/obligations/demand.mjs');

function derive({team,borrow,window,observation}){
  assert.equal(team,'joined disjoint indices');
  assert.equal(borrow,'immutable to join');
  assert.equal(window.maximize,'simultaneous consumers');
  assert.equal(observation.domain,'ordered exclusive span');
  const grant={participants:['min','extent','available'],
    end:['add','start',['ceil',['subtract','extent','start'],'participants']],
    acquire:'exclusive cursor advance',domain:observation.domain};
  const plan=demand({
    axes:['borrower','claim'],
    sources:[['operand','closure','immutable',[]],['owner','index','immutable',['borrower']],
      ['range','interval','seed',['borrower','claim']]],
    instructions:{
      bind:{inputs:['closure','index'],output:'borrow',law:identity({borrow,team})},
      evaluate:{inputs:['borrow','interval'],output:'completion',law:identity(grant)},
      join:{inputs:['completion'],output:'settlement',reduce:true,law:identity({team,repeat:observation.repeat})}},
    nodes:{view:['bind','operand','owner'],result:['evaluate','view','range'],settled:['join',['claim'],'result']},
    observations:[['settled','settlement',['borrower']]]});
  const {roots,steps}=plan.manifest;
  const region=residence(plan,roots[0].write);
  const ordered=steps[roots[0].step].bound;
  const local=steps.filter(s=>s.axes.some(a=>ordered.includes(a))).map(s=>s.step);
  const invariant=steps.filter(s=>!s.bound.length&&!local.includes(s.step)).map(s=>s.step);
  return {grant,program:plan.key,steps,region,ordered,invariant,local,join:roots[0].step};
}
export function dispatch(frames){
  const relation=derive(frames);
  return {...relation,address:identity(relation)};
}

function expression(tree){
  if(typeof tree==='string'){
    assert.ok(['start','extent','available','participants'].includes(tree));
    return tree;
  }
  const [op,x,y]=tree,a=expression(x),b=expression(y);
  switch(op){
    case 'min': return a+'.min('+b+')';
    case 'subtract': return '('+a+'-'+b+')';
    case 'add': return a+'+'+b;
    case 'ceil': return a+'.div_ceil('+b+')';
    default: throw Error('unbound grant operation');
  }
}

// Lower only the proven support pattern. The first successful advance
// creates a linear grant. A withdrawn or exhausted offer never resolves
// the erased operation. Subsequent claims stay inside its typed scope.
export function dispatchProgram(execution){
  const spec=dispatch(execution.frames);
  assert.deepEqual(execution.dispatch,spec,'unbound joined demand');
  const {grant,invariant,local,join,region,ordered}=spec;
  const {steps}=spec;
  assert.deepEqual(invariant.map(i=>steps[i].op),['bind']);
  assert.deepEqual(local.map(i=>steps[i].op),['evaluate']);
  assert.equal(steps[join].op,'join');
  const [operation]=invariant;
  assert.deepEqual(steps[local[0]].args,[{step:operation},{slot:region.lifetimes.at(-1).slot}]);
  assert.deepEqual(steps[join].args,[{step:local[0]}]);
  assert.deepEqual(region.operands.map(o=>[o.step,o.sharedOver]),
    [[operation,[...region.partition,...ordered]],[operation,ordered]]);
  assert.deepEqual(region.products,[{step:join,shape:region.partition}]);
  return `pub mod joined {
    use core::{ops::Range,sync::atomic::{AtomicUsize,Ordering::Relaxed}};
    pub struct Cursor { next:AtomicUsize, extent:usize, participants:usize }
    pub struct Grant<'a> { cursor:&'a Cursor, first:Range<usize> }
    impl Cursor {
        pub fn new(extent:usize,available:usize)->Self {
            let participants=${expression(grant.participants)};
            assert!(extent==0 || participants!=0);
            Self{next:AtomicUsize::new(0),extent,participants}
        }
        pub fn participants(&self)->usize {self.participants}
        fn claim(&self)->Option<Range<usize>> {
            let Self{extent,participants,..}=*self;
            let mut start=self.next.load(Relaxed);
            while start<extent {
                let end=${expression(grant.end)};
                match self.next.compare_exchange_weak(start,end,Relaxed,Relaxed) {
                    Ok(_)=>return Some(start..end),
                    Err(current)=>start=current,
                }
            }
            None
        }
        pub fn acquire(&self,resolve:impl FnOnce(Grant<'_>)) {
            if let Some(first)=self.claim(){resolve(Grant{cursor:self,first})}
        }
    }
    impl Grant<'_> {
        pub fn consume(self,lane:usize,body:&(impl Fn(usize,Range<usize>)+Sync)) {
            let mut span=self.first;
            loop {
                body(lane,span);
                let Some(next)=self.cursor.claim() else {return};
                span=next;
            }
        }
    }
}
`;
}
