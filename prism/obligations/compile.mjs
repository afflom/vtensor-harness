import {identity,capabilityGuest} from '../../src/prism/intent.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import equations from './equations.json' with {type:'json'};

// These are incidences, not an inventory of distinct weight addresses.
// A bound consumer includes its invocation. Port is the ordered source slot.
const address=x=>typeof x==='string'&&isLabel(6,x);
const compare=(a,b)=>a.key<b.key?-1:a.key>b.key?1:0;
const bits=Uint32Array.BYTES_PER_ELEMENT*8;
const words=n=>Math.ceil(n/bits);
export function compile(reads){
  if(!Array.isArray(reads)||!reads.length)throw Error('Missing operand uses');
  const slots=new Set(),groups=new Map();
  const uses=Array.from(reads,read=>{
    const {consumer,port,operand,representation,authority,lease,access,requires,...rest}=read;
    if(Object.keys(rest).length||access!=='immutable'||!Number.isSafeInteger(port)||port<0||
       ![consumer,operand,representation,authority,lease].every(address)||
       !Array.isArray(requires)||!Array.from(requires).every(address))
      throw Error('Unbound immutable read');
    const position=identity({consumer,port});
    if(slots.has(position))throw Error('Duplicate consumer port');
    slots.add(position);
    const binding={operand,representation,authority,lease,access};
    const view=identity(binding);
    if(!groups.has(view))groups.set(view,{key:view,...binding,verified:identity({verified:view})});
    const dependencies=[...new Set(requires)].sort();
    const key=identity({position,view,dependencies});
    return {key,consumer,port,view,dependencies,permit:identity({permit:key}),held:identity({held:key})};
  }).sort(compare);
  const views=[...groups.values()].sort(compare);
  const facts=[...new Set([...uses.flatMap(u=>[u.permit,u.held,...u.dependencies]),
    ...views.map(v=>v.verified)])].sort();
  const outputs=[],expressions=[],indices=new Map(facts.map((key,i)=>[key,i]));
  const fact=key=>{
    const i=indices.get(key);
    if(i===undefined)throw Error('Unknown evidence coordinate');
    return '(input['+Math.floor(i/bits)+'] & '+(2**(i%bits))+'u32 != 0)';
  };
  const members=new Map(views.map(v=>[v.key,[]]));
  for(const u of uses)members.get(u.view).push(u);
  const registers=new Map();
  function lower(row,[op,...args]){
    if(op==='all'&&args.length)return '('+args.map(x=>lower(row,x)).join(' & ')+')';
    if(args.length!==1)throw Error('Invalid relation arity');
    const [arg]=args;
    if(op==='not')return '!'+lower(row,arg);
    if(op==='fact')return fact(row[arg]);
    if(op==='view'&&groups.has(row.view))return fact(groups.get(row.view)[arg]);
    if(op==='every'&&Array.isArray(row[arg]))
      return row[arg].length?'('+row[arg].map(fact).join(' & ')+')':'true';
    if(op==='anyUse'&&members.has(row.key))
      return '('+members.get(row.key).map(u=>lower(u,arg)).join(' | ')+')';
    if(op==='result'&&registers.get(arg)?.has(row.key))return registers.get(arg).get(row.key);
    throw Error('Unbound operand relation');
  }
  for(const [domain,op,term] of equations){
    const rows=new Map([['use',uses],['view',views]]).get(domain);
    if(!rows||registers.has(op))throw Error('Invalid operand relation');
    const assigned=new Map();
    for(const row of rows){
      const name='r'+outputs.length;
      expressions.push('let '+name+' = '+lower(row,term)+';');
      outputs.push({op,key:row.key});
      assigned.set(row.key,name);
    }
    registers.set(op,assigned);
  }
  const manifest={capability:capabilityGuest.modelKappa,equations:structuredClone(equations),uses,views,facts,outputs};
  const key=identity(manifest);
  const n=words(facts.length),m=words(outputs.length);
  const program=[
    '#![no_std]',
    'pub const PROGRAM_ID:&str="'+key+'";',
    '#[allow(unused_parens)]',
    'pub fn resolve(input:&[u32;'+n+']) -> [u32;'+m+'] {',
    ...expressions,'[',
    ...Array.from({length:m},(_,j)=>outputs.slice(j*bits,(j+1)*bits)
      .map((_,i)=>'((r'+(j*bits+i)+' as u32) << '+i+')').join(' | ')+','),
    ']}',
    // The Wasm instance owns its buffers. Native and firmware take slices.
    '#[cfg(target_arch="wasm32")] mod abi {',
    'use core::sync::atomic::{AtomicU32,Ordering::Relaxed};',
    '#[panic_handler] fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }',
    '#[no_mangle] pub static PROGRAM:[u8;'+key.length+']=*b"'+key+'";',
    ...[['INPUT',n],['OUTPUT',m]].map(([id,size])=>
      '#[no_mangle] pub static '+id+':[AtomicU32;'+size+']=[const { AtomicU32::new(0) };'+size+'];'),
    '#[no_mangle] pub extern "C" fn evaluate(){',
    'let result=super::resolve(&core::array::from_fn(|i| INPUT[i].load(Relaxed)));',
    'for (cell,value) in OUTPUT.iter().zip(result){cell.store(value,Relaxed)}',
    '}}',''
  ].join('\n');
  return {key,manifest,program};
}
