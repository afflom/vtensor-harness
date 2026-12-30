import {lower,linesRust} from './observations.mjs';
// A64 physical lowering. Model terms describe postconditions and the owners
// allowed to establish them. The assembler resolves relocations and opcodes.
// The separate ELF verifier checks the resulting words before publication.
import assert from 'node:assert/strict';
const exact=(value,names)=>assert.deepEqual(Object.keys(value).sort(),names.split(' ').sort(),'unresolved processor fields');
const mask=([lsb,width])=>((1n<<BigInt(width))-1n)<<BigInt(lsb);
const hex=n=>'#0x'+n.toString(16);
const x=r=>'x'+r, w=r=>'w'+r;
const mem=(r,offset)=>'['+x(r)+', #'+offset+']';

function targets(p,m,u) {
  exact(p,'specifications environment volatile capabilities entries relations ports quiescence');
  assert.deepEqual(p.specifications,['Arm DDI 0487K.a','Arm DDI 0183G','Arm DEN 0022F','AAPCS64 2025Q1']);
  assert.deepEqual(p.environment,{execution:'A64',level:'EL1',translation:'identity',byteOrder:'little',stack:'full descending'});
  assert.ok(Array.isArray(p.volatile)&&p.volatile.every(r=>Number.isInteger(r)&&r>0&&r<16)
    &&new Set(p.volatile).size===p.volatile.length,'invalid AAPCS64 scratch grant');
  const c=p.capabilities;
  exact(c,'vector affinity context initial serial power');
  assert.deepEqual(c.vector,{register:'CPACR_EL1',field:[20,2],value:3,visibility:'context synchronization',other:'preserve'});
  assert.deepEqual(c.affinity,{register:'MPIDR_EL1',fields:[[0,8],[8,8],[16,8],[32,8]]});
  assert.deepEqual(c.context,{argument:0,layout:'lane',stackOffset:0,access:'immutable'});
  assert.deepEqual(c.initial,{section:'bss',owner:'primary',value:0,unit:'pointer'});
  assert.ok(m.sections.some(([name,mode])=>name===c.initial.section&&mode==='zero'));
  assert.deepEqual(c.serial,{device:'arm,pl011',owner:'primary',wordBits:32,data:0,
    profile:{format:['mode'],control:['tx','rx','enabled']}});
  const {base,...layout}=u;
  assert.ok(Number.isSafeInteger(base)&&base>0&&base%m.alignment===0&&base+u.control+4<=m.ram);
  assert.deepEqual(layout,{flags:24,empty:16,full:32,format:44,mode:112,control:48,enabled:1,tx:256,rx:512});
  assert.deepEqual(p.ports,{receive:['read','empty'],transmit:['write','full']});
  assert.equal(p.quiescence,'interrupt');
  assert.deepEqual(c.power,{conduit:'hvc',immediate:0,kind:'fast',owner:4,services:{
    on:[64,3,['affinity','entry','context'],'published'],off:[32,2,[],'retired'],
    status:[64,4,['affinity','level'],'observed']}});
  exact(p.entries,'primary secondary');
  exact(p.relations,'vector initial serial');
  const plan=[];
  for(const [role,symbol,stack,target,args] of [
    ['primary',m.entry,'linked','start',[]],
    ['secondary','prism_worker_boot','context','prism_worker',['context']]]) {
    const entry=p.entries[role];
    const {requires,...abi}=entry;
    assert.deepEqual(abi,{symbol,stack,target,arguments:args},'unauthorized entry ABI');
    const owners=Object.keys(p.relations).filter(k=>!c[k].owner||c[k].owner===role);
    const visiting=new Set(),done=new Set();
    function need(k) {
      assert.ok(owners.includes(k),'unowned reset effect');
      assert.ok(!visiting.has(k),'cyclic entry');
      if(done.has(k))return;
      visiting.add(k);
      const parents=p.relations[k];
      assert.ok(Array.isArray(parents)&&parents.length===new Set(parents).size);
      for(const parent of [...parents].sort())need(parent);
      visiting.delete(k);
      done.add(k);
    }
    assert.ok(Array.isArray(requires)&&new Set(requires).size===requires.length);
    for(const req of [...requires].sort())need(req);
    assert.deepEqual([...done].sort(),owners.sort(),'missing reset postcondition');
    plan.push({...abi,effects:[...done]});
  }
  assert.ok(p.relations.serial.includes('initial'),'serial before initialization');
  return plan;
}

export function entry(model) {
  const {processor:p,memory:m,uart:u}=model;
  const entries=targets(p,m,u),c=p.capabilities;
  const lines=['.section .text.boot,"ax"','.balign 4'];
  const literals=new Map();
  const instruction=(op,...values)=>lines.push(op+(values.length?' '+values.join(', '):''));
  function literal(r,value) {
    if(!literals.has(value))literals.set(value,'.Lprism_value_'+literals.size);
    instruction('ldr',x(r),literals.get(value));
  }
  const held=new Set();
  function withRegister(body){
    const r=p.volatile.find(v=>!held.has(v));
    assert.ok(r!==undefined,'insufficient scratch registers');
    held.add(r);
    body(r);
    held.delete(r);
  }
  function block(name,lower){
    lines.push('.global '+name,'.type '+name+',%function',name+':');
    lower();
    assert.equal(held.size,0);
    lines.push('.size '+name+', .-'+name);
  }
  const op=instruction;
  for(const e of entries)block(e.symbol,()=>{
    withRegister(ptr=>{
      if(e.stack==='linked')literal(ptr,'__stack_top');
      else op('ldr',x(ptr),mem(c.context.argument,c.context.stackOffset));
      op('mov','sp',x(ptr));
    });
    for(const name of e.effects)withRegister(a=>{
      const effect=c[name];
      switch(name) {
        case 'vector':
          op('mrs',x(a),effect.register);
          op('orr',x(a),x(a),hex(BigInt(effect.value)<<BigInt(effect.field[0])));
          op('msr',effect.register,x(a));
          op('isb');
          break;
        case 'initial':
          withRegister(limit=>{
            literal(a,'__'+effect.section+'_start');
            literal(limit,'__'+effect.section+'_end');
            const test='.Lprism_'+name,done=test+'_done';
            lines.push(test+':');
            op('cmp',x(a),x(limit));
            op('b.hs',done);
            op('str','xzr','['+x(a)+']','#8');
            op('b',test);
            lines.push(done+':');
          });
          break;
        case 'serial':
          literal(a,u.base);
          // The PL011 must be disabled while its line format changes.
          op('str','wzr',mem(a,u.control));
          for(const register of ['format','control'])withRegister(value=>{
            const valueBits=effect.profile[register].reduce((v,key)=>v|u[key],0);
            op('movz',w(value),hex(valueBits));
            op('str',w(value),mem(a,u[register]));
          });
          break;
        default:assert.fail('unknown processor requirement');
      }
    });
    op('b',e.target);
  });
  for(const name of Object.keys(p.ports).sort())block('prism_'+name,()=>{
    const [access,blocked]=p.ports[name],again='.Lprism_'+name;
    withRegister(base=>{
      literal(base,u.base);
      withRegister(flags=>{
        lines.push(again+':');
        op('ldr',w(flags),mem(base,u.flags));
        op('tbnz',w(flags),'#'+Math.log2(u[blocked]),again);
      });
      op(access==='read'?'ldr':'str','w0',mem(base,c.serial.data));
      op('ret');
    });
  });
  block('prism_halt',()=>{
    op('wfi');
    op('b','prism_halt');
  });
  block('prism_affinity',()=>{
    op('mrs','x0',c.affinity.register);
    withRegister(r=>{
      literal(r,c.affinity.fields.map(mask).reduce((a,b)=>a|b));
      op('and','x0','x0',x(r));
    });
    op('ret');
  });
  const power=c.power;
  for(const name of Object.keys(power.services).sort())block('prism_'+name,()=>{
    const [bits,number,arguments_,state]=power.services[name];
    // AAPCS64 arguments become SMCCC parameters after the function id.
    for(let i=arguments_.length;i>0;--i)op('mov',x(i),x(i-1));
    const id=2**31+(bits===64?2**30:0)+power.owner*2**24+number;
    literal(0,id);
    if(state!=='observed')op('dsb','sy');
    op(power.conduit,'#'+power.immediate);
    op('ret');
  });
  const api=lower(model,{op,block,withRegister,lines});
  lines.push('.balign 8');
  for(const [value,symbol] of literals)lines.push(symbol+':','.quad '+value);
  return api+linesRust(model)+'#[cfg(all(target_arch="aarch64",target_os="none"))]\ncore::arch::global_asm!('+
    JSON.stringify(lines.join('\n')+'\n')+');\n'+
    'pub const STACK_OFFSET:usize='+c.context.stackOffset+';\n';
}
