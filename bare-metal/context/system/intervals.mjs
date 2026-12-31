// An owned domain is partitioned into the live set, the free complement
// and outstanding leases. The suffix is represented by its boundary alone.
// The link target can permute the coordinates of an in-band record.
import assert from 'node:assert/strict';
const equal=assert.deepEqual;
const names=(o,fields)=>equal(Object.keys(o).sort(),fields.split(' ').sort());
const operands={
  ceiling:['bytes','bytes','bytes'],max:['bytes','bytes','bytes'],
  within:['flag','bytes','bytes','bytes'],
  distance:['count','count','count'],quotient:['count','bytes','bytes'],
  quotientUp:['count','bytes','bytes'],subtract:['count','count','count'],
  successor:['count','count'],product:['bytes','count','bytes']
};
const inputs=Object.fromEntries(['size','record','requested','alignment','begin','start','width','end',
  'frontier','published','page'].map(k=>[k,'bytes']));
for(const k of ['first','limit','slot','count'])inputs[k]='count';

// Normalize commutative reductions before comparing to the safety law.
// No name or operator from a model becomes a target identifier.
function law(term,expected) {
  function tree(node,type){
    if(typeof node==='string'){
      assert.ok(Object.hasOwn(inputs,node)&&inputs[node]===type,'unknown or incompatible extent');
      return node;
    }
    assert.ok(Array.isArray(node));
    const [op,...args]=node;
    assert.ok(Object.hasOwn(operands,op),'unresolved extent relationship');
    const [out,...ins]=operands[op];
    equal(type,out);equal(ins.length,args.length);
    const values=args.map((x,i)=>tree(x,ins[i]));
    return [op,...(op==='max'?values.sort():values)];
  }
  const type=operands[expected[0]][0];
  equal(tree(term,type),tree(expected,type),'incompatible extent law');
}
export function bounds(platform){
  const {allocation,alignment,extents:x}=platform;
  equal(allocation,'intervalComplement');equal(alignment,'layout');
  names(x,'owner domain free normal record suffix width alignment acquire retire reserve capacity first limit borrow observations');
  equal(x.owner,'primary');equal(x.domain,['private','halfOpen','exclusive']);
  equal(x.free,['complement','live','leases']);
  equal(x.normal,['ascending','maximal','disjoint']);
  equal([...x.record].sort(),['end','successor']);equal(x.suffix,'implicit');
  law(x.width,['ceiling','size','record']);
  law(x.alignment,['max','record','requested']);
  names(x.acquire,'witness start fits result');
  equal(x.acquire.witness,['least','alignedStart','fits']);
  law(x.acquire.start,['ceiling','begin','alignment']);
  law(x.acquire.fits,['within','start','width','end']);
  equal(x.acquire.result,['difference','free','grant']);
  names(x.retire,'witness result');
  equal(x.retire.witness,['adjacent','grant','free']);
  equal(x.retire.result,['union','free','grant']);
  names(x.reserve,'charge evidence release');
  law(x.reserve.charge,['max','published','frontier']);
  equal(x.reserve.evidence,['joined','revoked']);
  law(x.reserve.release,['ceiling','frontier','page']);
  law(x.capacity,['distance','first','limit']);
  law(x.first,['quotientUp','published','page']);
  law(x.limit,['quotient','end','page']);
  names(x.borrow,'address bytes domain');
  equal(x.borrow.domain,['nonempty','inside','descending','exclusive','scoped']);
  law(x.borrow.address,['product',['subtract','limit',['successor','slot']],'page']);
  law(x.borrow.bytes,['product','count','page']);
  equal([...x.observations].sort(),Object.keys(measures).sort());
  return x;
}
const evaluate=(node,env,target)=>typeof node==='string'?env[node]:
  target[node[0]](...node.slice(1).map(n=>evaluate(n,env,target)));
export function footprint(platform,word) {
  const x=bounds(platform),record=word*x.record.length;
  assert.ok(Number.isSafeInteger(record)&&record>0);
  return size=>evaluate(x.width,{size,record},{ceiling:(a,b)=>Math.ceil(a/b)*b});
}

// Reduction laws for the demand trace. Current quantities are updated
// before their dependent maxima. Counters never affect placement.
const measures={live:['balance','size'],occupied:['balance','width'],peakLive:['peak','self.live'],
  peakOccupied:['peak','self.occupied'],peakExtent:['peak','self.frontier-self.base'],
  requests:['count','acquire'],inspections:['count','visit'],failures:['count','refused']};
const rust={
  max:(a,b)=>'('+a+').max('+b+')',
  ceiling:(a,b)=>'('+a+').checked_next_multiple_of('+b+')',
  within:(a,w,b)=>a+'<='+b+'&&'+w+'<='+b+'-'+a,
  distance:(a,b)=>b+'.saturating_sub('+a+')',
  quotient:(a,b)=>a+'/'+b,quotientUp:(a,b)=>a+'.div_ceil('+b+')',
  product:(a,b)=>'('+a+')*'+b,subtract:(a,b)=>a+'-('+b+')',successor:a=>a+'+1'
};
const emit=(node,env={})=>evaluate(node,{...Object.fromEntries(Object.keys(inputs).map(k=>[k,k])),...env},rust);
const block=(head,...lines)=>head+'{\n'+lines.flat(Infinity).join('\n')+'\n}';
const bind=(name,rhs)=>'let '+name+'='+rhs+';';
const set=(place,value)=>place+'='+value+';';
const choose=(test,a,b)=>'if '+test+'{'+a+'}else{'+b+'}';
const method=(name,params,type,body,qualifier='')=>block('pub '+qualifier+'fn '+name+'('+params.map(
  name=>name.includes('self')?name:name+':usize').join(',')+')'+(type?'->'+type:''),body);
const ensure=term=>'assert!('+term+');';
const access=(address,field)=>'('+address+' as *mut usize).add('+field+')';
const write=(address,field,value)=>access(address,field)+'.write('+value+');';
const read=(address,field)=>access(address,field)+'.read()';

// Lower an interval set operation to a local replacement of one ordered
// neighbourhood. No object header is stored inside a live extent.
function replacement([op],x) {
  if(op==='difference')return {
    before:[bind('alignment',emit(x.alignment,{record:'RECORD'}))],
    candidate:[bind('start',emit(x.acquire.start)+'?')],
    predicate:emit(x.acquire.fits,{end:'stop'}),
    values:[bind('finish','start+width')],
    previous:'left',following:'after',
    segments:[['begin','start'],['finish',choose('tail','finish','stop')]],
    frontier:'self.frontier.max(finish)',answer:'Some(start)'
  };
  assert.equal(op,'union');
  // Only adjacent neighbours participate. The suffix has no record.
  return {
    before:[bind('finish','start+width')],
    candidate:[],predicate:'finish<=begin',
    values:[ensure('left_end<=start'),bind('lower',choose('left_end==start','left','start')),
      bind('touch','finish==begin'),bind('upper',choose('touch',choose('tail','lower','stop'),'finish'))],
    previous:choose('left_end==start','prior','left'),following:choose('touch','after','right'),
    segments:[['lower','upper']],frontier:choose('touch&&tail','lower','self.frontier'),answer:'()'
  };
}

export function intervalProgram(platform) {
  const x=bounds(platform);
  const link=x.record.indexOf('successor'),high=x.record.indexOf('end');
  const counters=Object.keys(measures).filter(k=>x.observations.includes(k));
  const count=event=>counters.flatMap(k=>{
    const [kind,arg]=measures[k],p='self.'+k;
    if(kind==='count'&&arg===event)return set(p,p+'.saturating_add(1)');
    if(!['acquire','retire'].includes(event))return [];
    if(kind==='balance')return set(p,p+(event==='acquire'?'+':'-')+arg);
    return kind==='peak'?set(p,p+'.max('+arg+')'):[];
  });
  const state=['base','head','frontier','published','end','limit','page',...counters];
  const stateOf=bindings=>block('Self',state.map(k=>k+':'+(bindings[k]??0)+','));
  const slot=emit(x.borrow.address);
  const first=emit(x.first),limit=emit(x.limit);
  const capacity=[bind('first',first),bind('limit',limit),emit(x.capacity)];
  const width=emit(x.width,{record:'RECORD'});
  function projection(name) {
    const p=replacement(x[name].result,x);
    const search=name==='acquire';
    // Emit a splice from right to left so that the old link is never
    // consulted after the first write. Zero-length fragments vanish.
    const splice=[bind('previous',p.previous),bind('mut successor',p.following),
      ...p.segments.toReversed().map(([a,b])=>block('if '+a+'<('+b+')',
        write(a,high,b),write(a,link,'successor'),set('successor',a))),
      choose('previous==0',set('self.head','successor'),write('previous',link,'successor'))];
    const commit=[bind('after',choose('tail','0',read('right',link))),
      p.values,splice,set('self.frontier',p.frontier),
      set('self.published',choose('self.page==0','self.frontier',
        emit(x.reserve.charge,{published:'self.published',frontier:'self.frontier'}))),
      count(name),'return '+p.answer+';'];
    const scan=[bind('tail','right==0'),bind('begin',choose('tail','self.frontier','right')),
      bind('stop',choose('tail','self.end',read('right',high))),
      count('visit'),p.candidate,block('if '+p.predicate,commit),
      search?block('if tail','return None;'):ensure('!tail'),
      ...(!search?[set('prior','left'),set('left_end','stop')]:[]),
      set('left','right'),set('right',read('right',link))];
    return method(name,['&mut self',search?'requested':'start','size'],search?'Option<usize>':'',
      [bind('width',width+(search?'?':'.unwrap()')),p.before,
       ...(!search?[bind('mut prior','0usize'),bind('mut left_end','0usize')]:[]),
       bind('mut left','0usize'),bind('mut right','self.head'),block('loop',scan)],'unsafe ');
  }
  return [
    'const RECORD:usize='+x.record.length+'*size_of::<usize>();',
    method('charge',['size'],'Option<usize>',[width],'const '),
    method('region',['size','_align'],'usize',['charge(size).unwrap()'],'const '),
    method('capacity',['page','published','end'],'usize',capacity),
    method('lease',['page','published','end','slot','count'],'(usize,usize)',[
      ensure('count!=0&&slot<capacity(page,published,end)&&count<=slot+1'),bind('limit',limit),
      '('+slot+','+emit(x.borrow.bytes)+')']),
    block('#[allow(non_snake_case)] pub struct Partition',state.map(k=>'pub(super) '+k+':usize,')),
    block('#[allow(dead_code)] impl Partition',
      method('empty',[],'Self',[stateOf({})],'const '),
      method('open',['start','end'],'Self',[bind('base','start.checked_next_multiple_of(RECORD).unwrap()'),
        ensure('base!=0&&base<=end'),stateOf({base:'base',frontier:'base',published:'base',limit:'end',end:'end'})]),
      method('track',['&mut self','page'],'',[ensure('self.page==0&&page.is_power_of_two()&&self.end==self.limit'),
        set('self.page','page')]),
      method('pending',['&self'],'usize',[ensure('self.page!=0&&self.limit==self.end'),
        bind('page','self.page'),bind('frontier','self.frontier'),
        bind('exposed',emit(x.reserve.release)+'.unwrap()'),
        'capacity(page,exposed,self.end)-capacity(page,self.published,self.end)']),
      method('settle',['&mut self'],'',[set('self.published','self.frontier')],'unsafe '),
      method('refuse',['&mut self'],'usize',[count('refused'),'0']),
      projection('acquire'),projection('retire'),
      method('metrics',['&self'],'[usize;'+counters.length+']',['['+counters.map(k=>'self.'+k).join(',')+']'])),
  ].join('\n')+'\n';
}
