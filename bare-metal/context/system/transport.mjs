// The target supplies volatile words, buffers and interrupt grants. Queue
// ownership, transitions and repeated scopes come from the admitted facts.
import assert from 'node:assert/strict';
import {transactions} from './transactions.mjs';

const block=lines=>'{\n'+lines.flat(Infinity).join('\n')+'\n}';
const fn=(signature,body)=>'fn '+signature+block(body);
const bind=(lhs,rhs)=>'let '+lhs+'='+rhs+';';
const put=(lhs,rhs)=>lhs+'='+rhs+';';
const check=test=>'assert!('+test+');';
const filter=test=>'if !('+test+'){return None}';
const repeat=(condition,body)=>'while '+condition+block(body);
const record=(name,fields,attributes='')=>attributes+'struct '+name+block(
  Object.entries(fields).map(([field,type])=>field+':'+type+','));
const value=(type,fields)=>type+block(Object.entries(fields).map(([key,v])=>key+':'+v+','));
const tuple=xs=>'('+xs.join(',')+')';

// MMIO word ordering and the split queue record types are wire properties.
// Rust names and types are supplied only by closed target dictionaries.
export function transport(t){
  const plans=transactions(t);
  const {registers:r,split:s}=t;
  const [available,header,stride]=s.available,[used,prefix,entry]=s.used;
  const index=s.index;
  const word='u32';
  const width=Number(word.slice(1));
  const pointer=(target,part)=>r[target]+part*(width/8);
  const read=(target,part=0)=>'get(base,'+pointer(target,part)+')';
  const write=(target,v,part=0)=>'set(base,'+pointer(target,part)+','+v+');';
  const program=(scope,env={})=>plans[scope].map(name=>{
    assert.ok(Object.hasOwn(lower,name),'unresolved wire effect '+name);
    const action=lower[name];
    return typeof action==='function'?action(env):action;
  });
  const descFields=['addr','len','flags','next'];
  const structure=[
    'const CHAIN:usize='+t.transfer.length+';',
    record('Desc',Object.fromEntries(descFields.map((key,i)=>[key,s.descriptor[i]])),
      '#[repr(C,align('+s.descriptor.reduce((n,v)=>n+Number(v.slice(1))/8,0)+'))] #[derive(Clone,Copy,Default)]'),
    record('Request',{header:'[u64;2]',status:'u8',expected:word},'#[derive(Clone,Copy,Default)]'),
    record('Ring',{desc:'Vec<Desc>',avail:'Vec<'+available+'>',used:'Vec<'+used+'>',requests:'Vec<Request>'}),
    record('Drive',{base:'usize',irq:'crate::irq::Grant',queue:'Ring',submitted:index,
      writable:'bool',bytes:'usize',max_data:'usize'},'pub ')
  ];
  const ring=value('Ring',{
    desc:'vec![Desc::default();n]',requests:'vec![Request::default();n/CHAIN]',
    avail:'vec![0;'+header+'+n*'+stride+']',used:'vec![0;'+prefix+'+n*'+entry+']'
  });
  const states={};
  let mask=0;
  for(const [key,bit] of t.states)states[key]=mask|=bit;

  // Collapse obligations by selector. The grant only contains offered
  // optional bits. Rights and required features must match after reset.
  const features=Object.entries(t.features).map(([key,bit])=>({
    key,page:Math.floor(bit/width),mask:2**(bit%width),law:t.negotiation[key]
  })).sort((a,b)=>a.page-b.page||a.mask-b.mask);
  const banks=Map.groupBy(features,v=>v.page);
  const feature=key=>features.find(v=>v.key===key);
  const selection={
    required:n=>String(n),
    advertised:n=>'(offer&'+n+')',
    storageRight:n=>'(if writable{0}else{'+n+'})'
  };
  const bits=group=>group.map(v=>selection[v.law](v.mask)).join('|');
  const rights=observation=>'('+observation+'&'+feature('readOnly').mask+'==0)==writable';
  const granted=key=>'bank'+feature(key).page+'&'+feature(key).mask+'!=0';
  const capacity='('+read('capacity')+' as usize)|(('+read('capacity',1)+' as usize)<<'+word+'::BITS)';
  // Snapshot is a fixed point over the generation of the entire demanded
  // tuple. A changed generation invalidates all of its observations.
  const snapshot=fields=>bind(tuple(Object.keys(fields).concat('')),'loop'+block([
    bind('epoch',read('generation')),
    ...Object.entries(fields).map(([name,expr])=>bind(name,expr)),
    'if '+read('generation')+'==epoch'+block(['break '+tuple(Object.keys(fields).concat(''))])
  ]));
  const limits={sectors:capacity,limit:'if '+granted('sizeMax')+'{'+read('segment')+' as usize}else{0}'};
  const bytes='sectors.checked_mul(super::context::SECTOR)';
  const maxWritten=word+'::MAX as usize-size_of::<u8>()';

  // Descriptor coordinates, permissions, successor and expected response
  // all project the same transfer relation.
  const fields={
    header:['req.header.as_ptr()','size_of_val(&req.header)'],
    payload:['ptr','len'],
    status:['core::ptr::addr_of_mut!(req.status)','size_of_val(&req.status)']
  };
  const flags={send:'0',direction:'if write{0}else{'+t.flags.write+'}',receive:String(t.flags.write)};
  const descriptors=t.transfer.map(([kind,mode],i)=>{
    const [address,length]=fields[kind],next=i+1<t.transfer.length;
    return put('q.desc[head+'+i+']',value('Desc',{addr:address+' as u64',len:length+' as u32',
      flags:'('+flags[mode]+')|'+(next?t.flags.next:0),next:next?'(head+'+(i+1)+') as '+index:0}));
  });
  const written=t.transfer.filter(([,mode])=>mode!=='send').map(([kind,mode])=>
    mode==='direction'?'(if write{0}else{len})':fields[kind][1]).join('+');
  const lower={
    ...Object.fromEntries(['magic','version','device'].map(key=>['identity.'+key,filter(read(key)+'=='+t[key])])),
    'selected.readOnly':write('offerPage',feature('readOnly').page),
    'matches.readOnly':filter(rights(read('offered'))),
    'stable.capacity':snapshot({sectors:capacity}),
    'matches.extent':[bind('bytes',bytes+'?'),filter('size.is_none_or(|n|n==bytes)')],
    'observed.bytes':'Some(bytes)',
    ...Object.fromEntries(Object.entries(states).map(([key,v])=>['status.'+key,write('status',v)])),
    'observed.reset':repeat(read('status')+'!='+states.reset,['core::hint::spin_loop();']),
    'indexed.banks':()=>Array.from(banks,([page,group])=>program('banks',{page,group})),
    'selected.offer':({page})=>write('offerPage',page),
    'observed.offer':bind('offer',read('offered')),
    'bound.bits':({page,group})=>bind('bank'+page,bits(group)),
    'matches.offer':({page,group})=>[
      check('offer&bank'+page+'==bank'+page),
      ...group.filter(v=>v.law==='storageRight').map(()=>check(rights('offer')))],
    'selected.accept':({page})=>write('acceptPage',page),
    'accepted.bits':({page})=>write('accepted','bank'+page),
    'observed.features':check(read('status')+'=='+states.features),
    'stable.limits':snapshot(limits),
    'matches.capacity':[check(bytes+'==Some(bytes)'),
      bind('max_data',maxWritten),bind('max_data','if limit==0{max_data}else{limit.min(max_data)}')],
    'selected.queue':write('select',t.queue),
    'observed.free':check(read('ready')+'==0'),
    'observed.maximum':bind('maximum',read('maximum')+' as usize'),
    'bound.slots':[bind('limit','maximum.min('+index+'::MAX as usize)'),
      bind('n','1usize<<limit.checked_ilog2().expect("queue unavailable")'),check('n>=CHAIN')],
    'allocated.ring':bind('mut q',ring),
    'published.size':write('size','n as '+word),
    ...Object.fromEntries(t.tables.map(([key,field])=>['published.'+key,[
      bind('address','q.'+field+'.as_mut_ptr() as usize'),write(key,'address as '+word),
      write(key,'(address>>'+word+'::BITS) as '+word,1)]])),
    'published.ready':write('ready',1),
    'bound.signal':bind('grant','crate::irq::route(base,irq,trigger)'),
    'granted.device':tuple(['q','max_data','grant']),
    'published.stopped':write('ready',0),
    'observed.stopped':check(read('ready')+'==0'),
    'bound.batch':[bind('count','input.len()'),bind('q','&mut self.queue'),bind('n','q.desc.len()'),
      check('count!=0 && count<=q.requests.len() && (!write||self.writable)')],
    'indexed.chains':()=>'for j in 0..count'+block(program('chains')),
    'resolved.span':bind('(offset,ptr,len)','input.at(j)'),
    'bounded.payload':check('len<=self.max_data && offset.checked_add(len).is_some_and(|end|end<=self.bytes)'),
    'aligned.payload':['offset','len'].map(v=>check(v+'%super::context::SECTOR==0')),
    'bound.head':[bind('head','j*CHAIN'),bind('req','&mut q.requests[j]')],
    'encoded.header':put('req.header','[if write{'+t.commands.write+'}else{'+t.commands.read+'},(offset/super::context::SECTOR) as u64]'),
    'pending.status':put('req.status',t.results.pending),
    'expected.length':put('req.expected',word+'::try_from('+written+').unwrap()'),
    'addresses.chain':descriptors,
    'published.head':put('q.avail['+header+'+((self.submitted as usize+j)%n)*'+stride+']','head as '+index),
    'bound.consumer':bind('mut consumed','self.submitted'),
    'advanced.producer':put('self.submitted','self.submitted.wrapping_add(count as '+index+')'),
    'published.producer':'store(&mut q.avail[1],self.submitted);',
    'notified.queue':write('notify',t.queue),
    'until.drained':()=>repeat('consumed!=self.submitted',program('drained')),
    'observed.signal':'crate::irq::wait(&self.irq);',
    'observed.cursor':bind('done','(load(&q.used[0])>>'+index+'::BITS) as '+index),
    'bounded.cursor':check('done.wrapping_sub(consumed)<=self.submitted.wrapping_sub(consumed)'),
    'until.caughtUp':()=>repeat('consumed!=done',program('caughtUp')),
    'bound.slot':bind('slot',prefix+'+(consumed as usize%n)*'+entry),
    'observed.head':bind('head','load(&q.used[slot]) as usize'),
    'bounded.head':check('head%CHAIN==0 && head/CHAIN<count'),
    'resolved.request':bind('req','&mut q.requests[head/CHAIN]'),
    'outstanding.request':check('req.expected!=0'),
    'observed.success':check('load(&req.status)=='+t.results.success),
    'observed.length':check('load(&q.used[slot+1])==req.expected'),
    'retired.request':put('req.expected',0),
    'advanced.consumer':put('consumed','consumed.wrapping_add(1)')
  };
  for(const name of Object.values(plans).flat())if(name.startsWith('visible.'))lower[name]='fence();';
  const device=[...structure,
    fn('probe(base:usize,writable:bool,size:Option<usize>)->Option<usize>',program('probe')),
    fn('activate(base:usize,irq:u32,trigger:usize,writable:bool,bytes:usize)->(Ring,usize,crate::irq::Grant)',program('activate')),
    'impl Drive'+block(['unsafe '+fn('submit(&mut self,input:Buffers<\'_>,write:bool)',
      [bind('base','self.base'),...program('submit')])]),
    'impl Drop for Drive'+block([fn('drop(&mut self)',[bind('base','self.base'),...program('withdraw')])])
  ].join('\n');
  return {device,storage:'pub const SECTOR:usize='+t.sector+';\n'+
    t.roles.map((name,i)=>'pub const '+name.toUpperCase()+'_DRIVE:usize='+i+';').join('\n')+'\n'};
}
