// Locate the unit-support arm by the ABI argument, never by an address,
// function number or generated label. Only make claims about linked WASM.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {reference} from '../linear-use/lower.mjs';

export function linked(wat,instructions,module,proof){
  const signature=reference().match(/pub unsafe extern "C" fn \$name\(([^)]+)\)/)[1];
  const ports=signature.split(',').map(p=>p.split(':')[0].trim()).filter(Boolean);
  const index=ports.indexOf('count');
  assert(index>=0);
  const sections=wat.trimEnd().split(/(?=^  \(func )/m);
  const sites=sections.map(section=>{
    const [header,...code]=section.split('\n').map(s=>s.trim().split(/\s+/));
    const symbol=header[1].slice(1);
    const stats=instructions.find(r=>r.module===module&&r.symbol===symbol);
    assert(stats);
    const [args]=section.match(/\(param [^)]+\)/);
    assert.equal(args,'(param '+ports.map(()=>'i32').join(' ')+')');
    const choices=code.flatMap(([op,arg],i)=>
      op==='local.get'&&+arg===index&&code[i+1][0]==='i32.const'&&code[i+1][1]==='1'&&
      code[i+2][0]==='i32.eq'&&code[i+3][0]==='if'?[i]:[]);
    assert.equal(choices.length,1);
    const [guard]=choices;
    assert(!code.slice(0,guard).some(([op,arg])=>['local.tee','local.set'].includes(op)&&+arg===index));
    const start=guard+4;
    let depth=1,after=start;
    for(;depth;after++){
      const [op]=code[after];
      if(['loop','if','block'].includes(op))depth++;
      if(op==='end')depth--;
      assert(op!=='else');
    }
    const branch=code.slice(start,after-1);
    assert.deepEqual(branch.at(-1).slice(0,2),['br','1']);
    const counts=rows=>{
      const count=op=>rows.filter(([key])=>key===op).length;
      return {copies:count('memory.copy'),loads:count('v128.load'),stores:count('v128.store'),
        dots:count('i32x4.dot_i16x8_s')};
    };
    assert.deepEqual({...counts(code),module,symbol},stats);
    const single=counts(branch),other=counts(code.slice(after));
    assert(single.dots>0&&other.dots>0);
    assert(!branch.some(([op])=>op.startsWith('call')||op.startsWith('memory.')));
    assert.deepEqual(branch.filter(([op])=>op.includes('.store')).map(([op])=>op),['f32.store']);
    assert(other.copies>0&&other.stores>0);
    const reductions=[verifyPairs(branch,proof,true),verifyPairs(code.slice(after),proof,false)];
    return {reductions,symbol,argument:index,body:identity(section),single,other};
  });
  assert.deepEqual(sites.map(s=>s.symbol).sort(),instructions.filter(i=>i.module===module).map(i=>i.symbol).sort());
  return sites;
}

// Count the actual translated pairs between the activation and the
// widening reduction. A lookup for a constant correction would add a
// second dot on the same activation half.
function verifyPairs(code,{parts}){
  const count=op=>code.filter(([instruction])=>instruction===op).length;
  const pairs=count('i16x8.relaxed_dot_i8x16_i7x16_s');
  assert.equal(pairs,parts.length);
  assert.equal(count('i32x4.dot_i16x8_s'),1);
  assert.equal(count('i16x8.add'),parts.length-1);
  assert.equal(count('i16x8.sub'),0);
  const sums=count('i32.load16_s');
  assert(sums>=parts.length);
  assert(count('i32.mul')>0);
  return {pairs,sums};
}
