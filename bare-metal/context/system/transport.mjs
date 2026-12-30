// Virtio split-queue projection. The host supplies MMIO, fences, addresses
// and interrupt delivery. All emitted offsets are checked register operands.
import assert from 'node:assert/strict';

function word(n){
  assert.ok(Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff,'invalid mmio word');
  return n;
}
export function transport(t){
  assert.equal(t.wire,'virtio-mmio-v2');
  assert.deepEqual(t.roles,['weights','context']);
  assert.deepEqual(t.states.map(v=>v[0]),['reset','acknowledge','driver','features','active']);
  assert.deepEqual(t.transfer,[['header','send'],['payload','direction'],['status','receive']]);
  assert.deepEqual(t.tables,[['descriptor','desc'],['available','avail'],['used','used']]);
  const r=t.registers;
  const offsets=new Set();
  for(const [name,n] of Object.entries(r)){
    assert.ok(word(n)%4===0);
    const width=name==='capacity'||t.tables.some(([key])=>name===key)?8:4;
    for(let b=n;b<n+width;b+=4){
      assert.ok(!offsets.has(b),'overlapping registers');
      offsets.add(b);
    }
  }
  const reg=name=>word(r[name]);
  const get=(name,base='base')=>'get('+base+','+reg(name)+')';
  const set=(name,value,base='base')=>'set('+base+','+reg(name)+','+value+');';
  const cumulative={};
  let mask=0;
  for(const [key,bit] of t.states){
    assert.ok(key==='reset'?bit===0:word(bit)>0&&(bit&(bit-1))===0&&(bit&mask)===0);
    cumulative[key]=mask|=bit;
  }
  const feature=name=>{
    const n=word(t.features[name]);
    assert.ok(n<64);
    return {page:Math.floor(n/32),bit:2**(n%32)};
  };
  const max=feature('sizeMax'),ro=feature('readOnly'),version=feature('modern');
  assert.equal(max.page,ro.page);
  assert.notEqual(max.bit,ro.bit);
  assert.notEqual(max.page,version.page);
  const tables=t.tables.map(([key,field])=>`{
      let addr=q.${field}.as_mut_ptr() as usize;
      ${set(key,'addr as u32')}
      set(base,${reg(key)+4},(addr>>u32::BITS) as u32);
  }`).join('\n');
  const identify=['magic','version','device'].map(k=>get(k)+'=='+word(t[k])).join(' && ');
  const ack=word(t.events.completed);
  const queue=word(t.queue);
  const device=`const CHAIN:usize=${t.transfer.length};
fn acknowledge(base:usize){
    let reason=${get('interrupt')};
    ${set('ack','reason')}
    assert_eq!(reason & !${ack}u32,0,"block configuration changed");
}
fn probe(base:usize,writable:bool,size:Option<usize>)->Option<usize>{
    if !(${identify}){return None}
    ${set('offerPage',ro.page)}
    if (${get('offered')} & ${ro.bit} == 0)!=writable{return None}
    let sectors=${get('capacity')} as usize | ((get(base,${reg('capacity')+4}) as usize)<<u32::BITS);
    let bytes=sectors.checked_mul(super::context::SECTOR)?;
    if size.is_some_and(|n|n!=bytes){return None}
    Some(bytes)
}
fn activate(base:usize,irq:u32,trigger:usize,writable:bool)->(Ring,usize){
    ${set('status',cumulative.reset)}
    while ${get('status')}!=${cumulative.reset}{core::hint::spin_loop()}
    ${set('status',cumulative.acknowledge)}
    ${set('status',cumulative.driver)}
    ${set('offerPage',max.page)}
    let offered=${get('offered')};
    let sizing=offered & ${max.bit};
    let mut max_data=u32::MAX as usize-size_of::<u8>();
    if sizing!=0{
        let limit=${get('segment')} as usize;
        if limit!=0 {max_data=max_data.min(limit);}
    }
    for (page,bits) in [(${max.page},sizing|if writable{0}else{${ro.bit}}),(${version.page},${version.bit})]{
        ${set('offerPage','page')}
        assert_eq!(${get('offered')}&bits,bits,"missing device feature");
        ${set('acceptPage','page')}
        ${set('accepted','bits')}
    }
    ${set('status',cumulative.features)}
    assert_eq!(${get('status')},${cumulative.features});
    ${set('select',queue)}
    assert_eq!(${get('ready')},0);
    let mut q=Ring::new(${get('maximum')} as usize);
    ${set('size','q.desc.len() as u32')}
    ${tables}
    fence();
    ${set('ready',1)}
    crate::irq::route(base,irq,trigger,acknowledge);
    ${set('status',cumulative.active)}
    (q,max_data)
}
#[inline] fn notify(base:usize){${set('notify',queue)}}
`;
  const fields={
    header:['req.header.as_ptr()','size_of_val(&req.header)'],
    payload:['ptr','len'],
    status:['core::ptr::addr_of_mut!(req.status)','size_of_val(&req.status)']
  };
  const writeFlag=word(t.flags.write);
  const flags={send:'0',direction:'if write {0} else {'+writeFlag+'}',receive:String(writeFlag)};
  const descriptors=t.transfer.map(([kind,mode],i)=>{
    const [address,length]=fields[kind],next=i+1<t.transfer.length;
    return `desc[head+${i}]=Desc{addr:${address} as u64,len:${length} as u32,
        flags:(${flags[mode]})|${next?word(t.flags.next):0},next:${next?'(head+'+(i+1)+') as u16':0}};`;
  });
  const written=t.transfer.filter(([,mode])=>mode!=='send').map(([kind,mode])=>
    mode==='direction'?'(if write{0}else{len})':fields[kind][1]).join('+');
  const chain=`#[inline] fn describe(desc:&mut [Desc],req:&mut Request,head:usize,offset:usize,
      ptr:*mut u8,len:usize,write:bool){
    req.header=[if write {${word(t.commands.write)}} else {${word(t.commands.read)}},
          (offset/super::context::SECTOR) as u64];
    req.status=${word(t.results.pending)};
    req.expected=u32::try_from(${written}).unwrap();
    ${descriptors.join('\n')}
}
const SUCCESS:u8=${word(t.results.success)};
`;
  assert.ok(t.sector>0 && (t.sector&(t.sector-1))===0);
  return {device:device+chain,storage:'pub const SECTOR:usize='+word(t.sector)+';\n'+
    t.roles.map((name,i)=>'pub const '+name.toUpperCase()+'_DRIVE:usize='+i+';').join('\n')+'\n'};
}
