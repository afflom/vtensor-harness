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
  names(x,'index owner domain free normal record suffix width alignment acquire retire reserve capacity first limit borrow observations');
  equal(x.owner,'primary');equal(x.domain,['private','halfOpen','exclusive']);
  equal(x.free,['complement','live','leases']);
  equal(x.normal,['ascending','maximal','disjoint']);
  equal([...x.record].sort(),['end','largest','left','right']);
  equal(x.index,{
    keys:'begin',children:['left','right'],height:['successor',['max','left','right']],
    largest:['max','width','left','right'],prune:['lt','largest','width'],
    order:['left','root','right'],balance:['unitDistance','height'],
    rankStorage:['residue','end','largest'],erase:['least','right'],
    shape:{outer:['a','x',['b','y','c']],inner:[['a','x','b'],'y',['c','z','d']]}
  },'unsupported search or rebalancing law');
  equal(x.suffix,'implicit');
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
const method=(name,params,type,body,qualifier='',visibility='pub ')=>block(visibility+qualifier+'fn '+name+'('+params.map(
  name=>name.includes('self')?name:name+':usize').join(',')+')'+(type?'->'+type:''),body);
const ensure=term=>'assert!('+term+');';
const access=(address,field)=>'('+address+' as *mut usize).add('+field+')';
const write=(address,field,value)=>access(address,field)+'.write('+value+');';
const read=(address,field)=>access(address,field)+'.read()';

// Ordered index over maximal intervals. Both growth and deletion recompose
// the same ordered join. A leaf owns its record until the splice commits.
// An aligned endpoint and a subtree width each have log2(record) free bits.
// Their product holds the rank proof for the complete address domain.
function index(x,count) {
  const fields=x.record;
  const fold=(term,scope)=>evaluate(term,scope,{
    max:(...terms)=>terms.reduce(rust.max),successor:rust.successor,lt:(a,b)=>a+'<'+b
  });
  const summary=name=>fold(x.index[name],{
    width:'(end-key)',...Object.fromEntries(x.index.children.map(k=>[k,k+'_entry.'+name]))
  });
  const field=k=>read('key',fields.indexOf(k));
  const kind=['key','end','left','right','largest','height'];
  const node=args=>'Entry'+block('',kind.map(k=>k+':'+(args[k]??k)+','));
  const def=block('#[derive(Clone,Copy,Default)] struct Entry',kind.map(k=>k+':usize,'));
  const view=method('view',['&mut self','key'],'Entry',[
    block('if key==0','return Entry::default();'),count('visit'),
    bind('a',field('end')),bind('b',field('largest')),
    node({left:field('left'),right:field('right'),end:'a-a%RECORD',largest:'b-b%RECORD',
      height:'a%RECORD+(b%RECORD)*RECORD'})],'unsafe ','');
  const wire={end:'end+height%RECORD',largest:'largest+height/RECORD',left:'left',right:'right'};
  const root=['&mut self','key','end','left','right'];
  const store=method('record',root,'usize',[
    x.index.children.map(k=>bind(k+'_entry','self.view('+k+')')),
    bind('height',summary('height')),
    bind('largest',summary('largest')),
    ensure('height<RECORD*RECORD'),
    fields.map((f,i)=>write('key',i,wire[f])),'key'],'unsafe ','');

  // At most one child changes by one level. Enumerate the two in-order
  // associations at the heavy edge. A tie uses the shorter derivation.
  const directions=x.index.children;
  const join=directions.map((side,i)=>{
    const other=directions[1-i];
    // In-order substitution, reflected for a heavy upper child. Only
    // record addresses are carried between independent subtree writes.
    function project(pattern,vertices,branches) {
      const lines=[];
      function term(node) {
        if(typeof node==='string')return branches[node];
        const [a,v,b]=node;
        const key=vertices[v];
        const args=[term(a),term(b)];
        if(i)args.reverse();
        const pair=key?[key+'.key',key+'.end']:['key','end'];
        const local='part'+lines.length;
        lines.push(bind(local,'self.record('+[...pair,...args].join(',')+')'));
        return local;
      }
      const result=term(pattern);
      return [...lines,'return '+result+';'];
    }
    const outer='heavy.'+side,inner='heavy.'+other;
    return block('if '+side+'_height>'+other+'_height+1',
      bind('heavy','self.view('+side+')'),
      block('if self.view('+outer+').height>=self.view('+inner+').height',
        project(x.index.shape.outer,{x:'heavy',y:null},{a:outer,b:inner,c:other})),
      bind('pivot','self.view('+inner+')'),
      project(x.index.shape.inner,{x:'heavy',y:'pivot',z:null},
        {a:outer,b:'pivot.'+side,c:'pivot.'+other,d:other}));
  });
  const balance=method('join',root,'usize',[
    directions.map(k=>bind(k+'_height','self.view('+k+').height')),join,
    'self.record(key,end,left,right)'],'unsafe ','');
  const patch=method('patch',['&mut self','root','key','end'],'usize',[
    block('if root==0',ensure('end>key'),'return self.record(key,end,0,0);'),
    bind('v','self.view(root)'),
    directions.map((k,i)=>block('if key'+(i?'>':'<')+'root',
      bind('child','self.patch(v.'+k+',key,end)'),
      'return self.join(root,v.end,'+directions.map(side=>side===k?'child':'v.'+side).join(',')+');')),
    block('if end!=0','return self.record(key,end,v.left,v.right);'),
    directions.map((k,i)=>block('if v.'+k+'==0','return v.'+directions[1-i]+';')),
    bind('mut next','self.view(v.right)'),
    block('while next.left!=0',set('next','self.view(next.left)')),
    bind('child','self.patch(v.right,next.key,0)'),
    'self.join(next.key,next.end,v.left,child)'],'unsafe ','');
  const between=method('neighbours',['&mut self','start'],'(Entry,Entry)',[
    bind('mut left','Entry::default()'),bind('mut right','Entry::default()'),
    bind('mut cursor','self.head'),
    block('while cursor!=0',bind('v','self.view(cursor)'),
      choose('start<cursor',set('right','v')+set('cursor','v.left'),set('left','v')+set('cursor','v.right'))),
    '(left,right)'],'unsafe ','');
  const query=method('first',['&mut self','root','width','alignment'],'Option<(usize,Entry)>',[
    bind('v','self.view(root)'),
    block('if '+fold(x.index.prune,{largest:'v.largest',width:'width'}),'return None;'),
    block('if let Some(match_) = self.first(v.left,width,alignment)','return Some(match_);'),
    bind('start',emit(x.acquire.start,{begin:'root'})+'?'),
    block('if '+emit(x.acquire.fits,{end:'v.end'}),'return Some((start,v));'),
    'self.first(v.right,width,alignment)'],'unsafe ','');
  return {def,methods:[view,store,balance,patch,between,query]};
}


export function intervalProgram(platform) {
  const x=bounds(platform);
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
  const tree=index(x,count);
  const change=(from,to)=>set('self.head','self.patch(self.head,'+from+','+to+')');
  function projection(name) {
    const difference=x[name].result[0]==='difference';
    const common=[
      set('self.published',choose('self.page==0','self.frontier',
        emit(x.reserve.charge,{published:'self.published',frontier:'self.frontier'}))),
      count(name)];
    const split=[
      bind('alignment',emit(x.alignment,{record:'RECORD'})),
      bind('start',
        block('if let Some((at,span))=self.first(self.head,width,alignment)',
          bind('finish','at+width'),
          change('span.key',choose('at==span.key','0','at')),
          block('if finish<span.end',change('finish','span.end')),'at')
        +block('else',bind('at',emit(x.acquire.start,{begin:'self.frontier'})+'?'),
          block('if !('+emit(x.acquire.fits,{start:'at',end:'self.end'})+')','return None;'),
          block('if self.frontier<at',change('self.frontier','at')),
          set('self.frontier','at+width'),'at')),
      common,'Some(start)'];
    const merge=[
      bind('finish','start+width'),bind('(lower,upper)','self.neighbours(start)'),
      ensure('lower.end<=start&&finish<=self.frontier&&(upper.key==0||finish<=upper.key)'),
      bind('from',choose('lower.end==start','lower.key','start')),
      block('if finish==self.frontier',block('if from!=start',change('from','0')),
        set('self.frontier','from'))+
      block('else',bind('until',choose('upper.key==finish',change('finish','0')+'upper.end','finish')),
        change('from','until')),
      common];
    return method(name,['&mut self',difference?'requested':'start','size'],difference?'Option<usize>':'',
      [bind('width',width+(difference?'?':'.unwrap()')),difference?split:merge],'unsafe ');
  }

  return [
    'const RECORD:usize='+x.record.length+'*size_of::<usize>();',
    // A balanced tree at least doubles its minimum population plus one
    // every two levels. The residue pair must cover every reachable rank.
    'const _:()=assert!(2*(usize::BITS as usize)<RECORD*RECORD);',
    method('charge',['size'],'Option<usize>',[width],'const '),
    method('region',['size','_align'],'usize',['charge(size).unwrap()'],'const '),
    method('capacity',['page','published','end'],'usize',capacity),
    method('lease',['page','published','end','slot','count'],'(usize,usize)',[
      ensure('count!=0&&slot<capacity(page,published,end)&&count<=slot+1'),bind('limit',limit),
      '('+slot+','+emit(x.borrow.bytes)+')']),
    tree.def,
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
      tree.methods,projection('acquire'),projection('retire'),
      method('metrics',['&self'],'[usize;'+counters.length+']',['['+counters.map(k=>'self.'+k).join(',')+']'])),
  ].join('\n')+'\n';
}
