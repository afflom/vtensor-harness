// Resolve a finite coefficient cut before lowering either traversal.
// No float operation may move across the result of the integer fold.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../../../src/prism/intent.mjs';
import {finite,lowerFinite,ranges} from '../../../prism/obligations/finite.mjs';
import {support,lowerSupport} from '../../../prism/obligations/support.mjs';
import {correctionDomain} from './fields.mjs';
import {family} from './cohort.mjs';
import {specialize} from './resolution.mjs';

export function expression(x,units){
  const {outer,independent,ordered}=x.contractions.traversal;
  const activation=Object.entries(x.activations.equations).filter(([,v])=>v.sums);
  assert.equal(activation.length,1,'ambiguous activation owner');
  assert.equal(activation[0][1].sums,'orderedSigned16');
  const consumes=(term,k)=>Array.isArray(term)?term.slice(1).some(t=>consumes(t,k)):term===k;
  const reductions=Object.entries(x.contractions.equations).filter(([,law])=>
    Object.values(law.transition.state).some(term=>consumes(term,'correction')));
  assert.equal(reductions.length,1);
  const [[settlement,law]]=reductions;
  assert.deepEqual(law.transition.state.total,['sub32','total',['mul32',['mul32','minimum','factor'],['round','correction']]]);
  const formats=[...units].filter(([,v])=>v.basis==='affine').map(([k])=>k);
  const domains=Object.values(x.representations.affine).map(correctionDomain);
  assert.ok(formats.length&&formats.length===domains.length);
  const [domain]=domains;
  for(const other of domains)assert.deepEqual(other,domain,'incompatible coefficient scope');
  const {size,width,bound}=domain;
  const reduce=['group'],scope=[...independent,...ordered];
  const graph=finite({axes:[...outer,...scope,...reduce],partition:outer,reduce,write:[...scope,...outer],
    ports:[{axes:[...scope,...reduce],interval:[-width*128,width*127]},
      {axes:[...outer,...ordered,...reduce],interval:[0,bound]}]});
  const proof=ranges(graph,{[graph.cut.reduce[0]]:size},Int32Array.BYTES_PER_ELEMENT*8);
  return {activation:activation[0][0],settlement,formats,domain,graph,proof};
}

export function table({graph,domain}){
  const {slot,retained,reduce,origin}=graph.cut;
  assert.equal(slot,1);
  assert.equal(origin,0);
  assert.equal(reduce.length,1);
  assert.equal(graph.cut.values,domain.bound+1);
  const scoped=retained.filter(i=>!reduce.includes(i));
  const {build,evaluate}=lowerFinite(graph,scoped,{
    tabulate:(i,f)=>'core::array::from_fn(|i'+i+'|'+f('i'+i)+')',
    domain:(_n,_lo,f)=>'core::array::from_fn(|m|'+f('m as i32')+')',
    input:(s,[i],axes)=>{
      assert.equal(s,0);assert.deepEqual(axes,scoped);
      return 'sums['+i+'] as i32';
    },multiply:(a,b)=>a+'*'+b,
    fold:(i,f)=>'{let mut value=0;for i'+i+' in 0..SUMS{value+='+f('i'+i)+';}value}',
    index:(s,[i],axes,base)=>{
      assert.equal(base,0);assert.equal(s,slot);
      assert.deepEqual(axes,graph.graph.manifest.ports[s].axes.filter(a=>!reduce.includes(a)));
      return 'usize::from(minima['+i+']&FACTOR_MASK)';
    },
    lookup:([i],m)=>'self.0['+i+']['+m+']'
  });
  return `const DOMAIN:usize=FACTOR_MASK as usize+1;
const _:()={
    assert!(DOMAIN.is_power_of_two()&&LANES%SUMS==0);
    assert!((LANES/SUMS)*(-(i8::MIN as i32)) as usize<=i16::MAX as usize);
    assert!(LANES*(-(i8::MIN as i32)) as usize*FACTOR_MASK as usize<=i32::MAX as usize);
};
const fn verify_binding(){
    assert!(SUMS==${domain.size}&&LANES/SUMS==${domain.width}&&DOMAIN==${graph.cut.values});
}
pub struct Terms([[i32;DOMAIN];SUMS]);
impl Terms {
    pub const DIRECT:usize=super::CORRECTION_PRODUCTS;
    pub const COUNT:usize=SUMS*DOMAIN;
    pub const PER_ROW:usize=SUMS;
    pub fn new(group:&Group)->Self{
        let sums=super::unpack(&group.2);
        Self(${build})
    }
    #[inline(always)]
    pub fn evaluate(&self,minima:&[u8;SUMS])->i32${evaluate}
}
pub struct Bound<'a>(pub &'a Group,pub &'a Terms);
impl super::ResidueInput for Bound<'_>{
    type Header=[u8;SUMS];
    #[inline(always)]
    fn header(minima:[u8;SUMS])->Self::Header{minima}
    #[inline(always)]
    fn group(&self)->&Group{self.0}
    #[inline(always)]
    fn minimum(&self,header:&Self::Header)->i32{self.1.evaluate(header)}
}
`;
}

// Segment time is a physical counter delta. Distinguish the once-per-cut
// allocation and binding from the joined per-row kernel. Transport is the
// same ordered read on both paths and is measured independently.
const priceInputs={owners:'extent',blocks:'extent',rows:'extent',
  absent:'extent',direct:'rate',lookup:'rate',bind:'rate',build:'rate'};
export function pricing(){
  const op=(result,...args)=>({args,result,pure:true});
  return support({inputs:priceInputs,operators:{
      multiply:op('extent','extent','extent'),quote:op('ticks','rate','extent'),
      add:op('ticks','ticks','ticks'),less:op('flag','ticks','ticks')},
    expressions:{bindings:['multiply','owners','blocks'],terms:['multiply','bindings','rows'],
      missing:['multiply','absent','blocks'],construct:['quote','build','missing'],join:['quote','bind','bindings'],
      overhead:['add','construct','join'],shared:['quote','lookup','terms'],placed:['add','overhead','shared'],
      original:['quote','direct','terms'],benefit:['less','placed','original']},roots:['benefit']});
}
// All extent operations are monotone over the admitted natural numbers.
// A batch has at most one input per admitted position. The missing
// partition is a subset. Check the complete upper corner before linking.
export function verifyWork(price,units,operands,positions,wordBits){
  assert.deepEqual(price,pricing());
  const limit=1n<<BigInt(wordBits);
  const check=n=>{
    assert(n>0n&&n<limit,'unrepresentable measurement support');
    return n;
  };
  for(const [,,fmt,width,rows] of operands){
    const {lanes,basis}=units.get(fmt);
    if(basis!=='affine')continue;
    assert.equal(width%lanes,0);
    const domain={owners:positions,absent:positions,blocks:width/lanes,rows};
    const slots=Object.keys(priceInputs).map(k=>priceInputs[k]==='extent'?check(BigInt(domain[k])):null);
    for(const {operation,inputs,results} of price.manifest.steps){
      assert.deepEqual(results,[slots.length]);
      const [a,b]=inputs.map(i=>slots[i]);
      if(operation==='quote')assert.equal(typeof b,'bigint');
      slots.push(operation==='multiply'?check(a*b):null);
    }
  }
}

// Scope each observation by the laws it estimates. The provider binds
// executable surface and clock at activation. Operand contents, request
// serials, transient population and causal state are not rate identities.
export function costScope(contract,price){
  const {activation,settlement,graph,domain,proof,formats}=contract;
  const prerequisites={activation,settlement,expression:graph.key,domain,proof,
    pricing:price.key,physical:['surface','workers','ticksPerSecond','directProducts','tableBytes','linkBytes'],
    axes:['wireFormat','sharedTraversal'],intervals:{
      build:'absent blocks',bind:'bound blocks',direct:'products',lookup:'products'}};
  const relation=identity(prerequisites);
  const addresses=formats.map(format=>[false,true].map(shared=>identity({relation,format,shared})));
  assert.equal(new Set(addresses.flat()).size,addresses.flat().length);
  return {relation,prerequisites,addresses};
}

// Project the work ports of each competing realization from the quoted
// dependencies. A support may be shared by several intervals. Every
// measured interval must have exactly one origin on its execution path.
function costs({formats},price,scope){
  const fields=Object.keys(scope.prerequisites.intervals);
  const ports=Object.keys(priceInputs);
  const work=new Map();
  const {lines,outputs}=lowerSupport(price,ports,{
    multiply:(a,b)=>a+'.checked_mul('+b+').expect("admitted work extent")',
    quote:(r,n)=>{
      assert(fields.includes(r)&&!work.has(r),'ambiguous measurement support');
      work.set(r,n);
      return 'self.'+r+'.quote('+n+',before.'+r+')';
    },
    add:(a,b)=>'Estimate::join('+a+','+b+')',
    less:(a,b)=>'Estimate::select('+a+','+b+')'
  });
  assert.equal(work.size,fields.length);
  assert.equal(outputs.length,1);
  const extents=[],comparison=[];
  price.manifest.steps.forEach(({operation},i)=>
    (operation==='multiply'?extents:comparison).push(lines[i]));
  return `#[derive(Clone,Copy,Default)]
struct ObservationRate{count:u128,ticks:u64}
impl ObservationRate{
    fn observe(&mut self,count:usize,ticks:u64){
        assert!(count!=0||ticks==0);
        *self=Self{count:self.count.checked_add(count as u128).expect("observation extent"),
            ticks:self.ticks.checked_add(ticks).expect("observation clock")};
    }
    fn since(&self,prior:&Self)->Self{
        Self{count:self.count-prior.count,ticks:self.ticks-prior.ticks}
    }
    fn quote(&self,count:usize,prior:Self)->Option<Estimate>{
        if count==0{return Some(Estimate::default());}
        if self.count==0{return None;}
        let ticks=(self.ticks as u128*count as u128).div_ceil(self.count);
        Some(Estimate{ticks:(0,ticks),inherited:prior.count!=0})
    }
}
// Each quote fits the product of two machine words. Preserve carries
// through the entire reduction, even when their sum exceeds that domain.
#[derive(Clone,Copy,Default)]
struct Estimate{ticks:(usize,u128),inherited:bool}
impl Estimate{
    fn join(left:Option<Self>,right:Option<Self>)->Option<Self>{
        let (a,b)=(left?,right?);
        let (low,carry)=a.ticks.1.overflowing_add(b.ticks.1);
        Some(Self{ticks:(a.ticks.0+b.ticks.0+usize::from(carry),low),
            inherited:a.inherited||b.inherited})
    }
    fn select(left:Option<Self>,right:Option<Self>)->(bool,bool){
        match (left,right){
            (Some(a),Some(b))=>(a.ticks<b.ticks,a.inherited||b.inherited),
            // Resolve missing measurements on demanded work in graph order.
            (None,_)=>(true,false),
            (_,None)=>(false,false),
        }
    }
}
#[must_use]
struct Placement{
    indexed:bool,inherited:bool,fmt:u32,owners:usize,
    ${fields.map(k=>k+':usize').join(',')}
}
#[derive(Clone,Copy,Default)]
struct PlacementRates{${fields.map(k=>k+':ObservationRate').join(',')}}
impl PlacementRates{
    fn since(&self,prior:&Self)->Self{
        Self{${Object.keys(scope.prerequisites.intervals).map(k=>k+':self.'+k+'.since(&prior.'+k+')').join(',')}}
    }
    fn resolve(&self,before:&Self,fmt:u32,owners:usize,blocks:usize,rows:usize,absent:usize,eligible:bool)->Placement{
        assert!(owners!=0&&rows!=0&&blocks!=0&&absent<=owners);
        ${extents.join('\n        ')}
        let (indexed,inherited)=if eligible{
            ${comparison.join('\n            ')}
            ${outputs[0]}
        }else{(false,false)};
        Placement{indexed,inherited,fmt,owners,${fields.map(k=>k+':'+work.get(k)).join(',')}}
    }
}
#[derive(Clone,Copy,Default)]
pub struct ContractionCosts([[PlacementRates;2];${formats.length}]);
impl ContractionCosts{
    const FORMATS:[u32;${formats.length}]=[${formats.join(',')}];
    fn for_format(&mut self,fmt:u32,owners:usize)->&mut PlacementRates{
        let format=match fmt{${formats.map((fmt,i)=>fmt+'=>'+i).join(',')},_=>panic!("unbound format")};
        &mut self.0[format][usize::from(owners!=1)]
    }
}
#[derive(Clone,Copy,PartialEq,Eq)]
struct PriceScope{
    surface:[u8;32],workers:usize,frequency:u64,direct:usize,table:usize,link:usize,
}
impl PriceScope{
    fn bind(surface:[u8;32],workers:usize,frequency:u64)->Self{
        assert!(workers!=0&&frequency!=0);
        Self{surface,workers,frequency,direct:packed::Terms::DIRECT,
            table:size_of::<packed::Terms>(),link:size_of::<packed::Bound>()}
    }
}
pub struct PriceHistory{scope:PriceScope,rates:ContractionCosts}
#[derive(Default)]
pub struct PriceWindow{begin:Option<ContractionCosts>,pub reused:usize}
impl PriceHistory{
    const RELATION:&'static str="${scope.relation}";
    const ADDRESSES:[[&'static str;2];${formats.length}]=${JSON.stringify(scope.addresses)};
    fn activate(scope:PriceScope)->Self{
        Self{scope,rates:Default::default()}
    }
    fn align(&mut self,basis:PriceScope){
        if self.scope!=basis{*self=Self::activate(basis);}
    }
    fn select(&mut self,window:&mut PriceWindow,fmt:u32,owners:usize,blocks:usize,rows:usize,absent:usize,eligible:bool)->Placement{
        let opening=window.begin.get_or_insert_with(||self.rates);
        let rates=self.rates.for_format(fmt,owners);
        let before=opening.for_format(fmt,owners);
        let plan=rates.resolve(before,fmt,owners,blocks,rows,absent,eligible);
        window.reused+=usize::from(plan.inherited);
        plan
    }
    fn publish(&self,window:&PriceWindow){
        let scope=self.scope;
        report!("COST_SCOPE {} workers {} frequency {} direct {} table {} link {} reused {}",
            Self::RELATION,scope.workers,scope.frequency,scope.direct,scope.table,scope.link,window.reused);
        let start=window.begin.as_ref().unwrap_or(&self.rates);
        for (index,(fmt,paths)) in ContractionCosts::FORMATS.into_iter().zip(&self.rates.0).enumerate(){
            for (shared,current) in paths.iter().enumerate(){
                let previous=&start.0[index][shared];
                let c=current.since(previous);
                report!("COST_PRIOR {} format {} shared {} direct {} ticks {} indexed {} ticks {} bindings {} ticks {} built {} ticks {}",
                    Self::ADDRESSES[index][shared],fmt,shared,previous.direct.count,previous.direct.ticks,
                    previous.lookup.count,previous.lookup.ticks,previous.bind.count,previous.bind.ticks,
                    previous.build.count,previous.build.ticks);
                report!("PLACEMENT format {} shared {} direct {} ticks {} indexed {} ticks {} bindings {} ticks {} built {} ticks {}",
                    fmt,shared,c.direct.count,c.direct.ticks,c.lookup.count,c.lookup.ticks,c.bind.count,c.bind.ticks,
                    c.build.count,c.build.ticks);
            }
        }
    }
}
`;
}

// Only the active provider can settle observations into its ledger.
// A new reporting window cannot reset the provider or choose another
// basis. Frequency and the worker grant are checked once on first use.
function owner(scope,price){
  // Recover the exact quote frontier of each alternative. The physical
  // binding supplies elapsed intervals only, never their denominators.
  const {steps,outputs}=price.manifest;
  const defs=new Map(steps.map(s=>[s.results[0],s]));
  function frontier(id){
    const {operation,inputs}=defs.get(id);
    if(operation==='quote')return [inputs[0]];
    assert.equal(operation,'add');
    return inputs.flatMap(frontier);
  }
  const root=defs.get(outputs[0]);
  assert.equal(root.operation,'less');
  const groups=root.inputs.map(i=>frontier(i).map(slot=>{
    const name=Object.keys(priceInputs)[slot];
    assert.equal(priceInputs[name],'rate');
    return name;
  }));
  const covered=groups.flat();
  assert.deepEqual(covered.toSorted(),Object.keys(scope.prerequisites.intervals).sort());
  const carriers=[],methods=groups.map((fields,index)=>{
    const name=index===0?'Indexed':'Direct';
    carriers.push('pub(super) struct '+name+'Time{'+fields.map(k=>'pub(super) '+k+':u64').join(',')+'}');
    return `    pub(super) fn settle_${name.toLowerCase()}(&mut self,plan:Placement,time:${name}Time){
        assert_eq!(plan.indexed,${index===0});
        let rates=self.prices.rates.for_format(plan.fmt,plan.owners);
        ${fields.map(k=>'rates.'+k+'.observe(plan.'+k+',time.'+k+');').join('\n        ')}
    }`;
  });
  return `${carriers.join('\n')}
impl Store{
    pub(super) fn placement(&mut self,fmt:u32,owners:usize,blocks:usize,rows:usize,absent:usize,eligible:bool)->Placement{
        if self.receipt.window.begin.is_none(){
            self.prices.align(PriceScope::bind(SURFACE_ID,team::width(),frequency()));
        }
        self.prices.select(&mut self.receipt.window,fmt,owners,blocks,rows,absent,eligible)
    }
${methods.join('\n')}
}
`;
}

export function derive(x,units,kappa,evidence,path){
  const read=name=>readFileSync(path.replace(/continuation\.json$/,name),'utf8');
  const prior=JSON.parse(read('continuation.json')),archive=JSON.parse(read('recording.json'));
  assert.equal(prior.modelKappa,x.provider);
  const contract=expression(x,units),price=pricing();
  const region=specialize(x.equivalence.substitutions.products.domain);
  const scope=costScope(contract,price);
  const files={algebra:table(contract),economy:owner(scope,price),cohort:costs(contract,price,scope)+family(region,true)};
  const before={},bindings={};
  for(const name of ['partial','resident']){
    const file='src/'+name+'.rs';
    const old=Object.hasOwn(archive,file)?archive[file]:read(name+'.rs');
    const current=readFileSync(file,'utf8');
    assert.equal(prior.artifacts[file],kappa(Buffer.from(old)));
    if(name==='resident'){
      const inserts=[
        ['pub struct Receipt {','    pub window: PriceWindow,'],
        ['pub struct Store {','    prices: PriceHistory,'],
        ['include!("../.local/system/holds.rs");','include!("../.local/system/economy.rs");'],
        ['        let mut store = Self {','            prices: PriceHistory::activate(PriceScope::bind(SURFACE_ID, team::width(), frequency())),'],
        ['            r.partial_ticks\n        );','        self.prices.publish(&r.window);']
      ];
      let expected=old;
      for(const [anchor,line] of inserts){
        assert.equal(expected.split(anchor).length,2);
        expected=expected.replace(anchor,anchor+'\n'+line);
      }
      assert.equal(current,expected);
    }else{
      assert.equal(current.slice(current.indexOf('use super')),old.match(/use super[^;]+;/)[0]+
        '\ninclude!("../.local/system/algebra.rs");\ninclude!("../.local/system/support.rs");\nconst _: () = verify_binding();\n');
      assert(current.slice(0,current.indexOf('use super')).trim().split('\n').every(s=>s.startsWith('//')));
    }
    bindings[file]=[prior.artifacts[file],kappa(Buffer.from(current))];before[name]=old;
  }
  const unit='.local/system/cohort.rs';
  bindings[unit]=[prior.artifacts[unit],kappa(Buffer.from(files.cohort))];
  const projections=Object.fromEntries(Object.entries(files).filter(([name])=>name!=='cohort')
    .map(([name,source])=>['.local/system/'+name+'.rs',kappa(Buffer.from(source))]));
  const witness={relation:'finite indexed placement',evidence,contract,price,scope,bindings,projections};
  return {files,witness,before};
}
