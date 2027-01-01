// Locate the unit-support arm by the ABI argument, never by an address,
// function number or generated label. Only make claims about linked WASM.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {reduction} from '../../prism/obligations/affine-dot.mjs';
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

// LLVM can reassociate the i16 add/sub nodes in the residue ring. Only
// the corrected representative enters a widening dot. Bind the two bias
// consumers to the very same loads as their respective translated dots.
function verifyPairs(code,{parts,offset},single){
  const dot='i16x8.relaxed_dot_i8x16_i7x16_s';
  const width=parts[0].length;
  const constant=Buffer.alloc(width,offset).toString('hex');
  const locals=[];
  const use=[];
  const algebra=[];
  const seen=new Set();
  let result;
  for(const [i,[op,...args]] of code.entries()){
    const [prior,arg]=code[i-1]??[];
    if(op==='local.tee'||op==='local.set')assert(!seen.has(args[0]),'activation overwritten');
    if(op==='v128.load'&&args.includes('align=1')){
      assert.equal(code[i+1][0],'local.tee');
      locals.push(code[i+1][1]);
      if(single){
        if(locals.length===1)assert.equal(prior,'local.tee');
        else assert.deepEqual([prior,arg],['local.get',use[0]]);
        use.push(arg);
        const displacement=parts[locals.length-1][0];
        assert.deepEqual(args,displacement?['offset='+displacement,'align=1']:['align=1']);
      }
      assert.equal(new Set(locals).size,locals.length);
    }
    if(op===dot){
      assert(!result);
      if(prior==='v128.const'){
        assert.equal(code[i-1].slice(2).map(v=>v.slice(2)).join(''),constant);
        const [load,id]=code[i-2];
        assert.equal(load,'local.get');
        assert(seen.delete(id),'bias not bound to an outstanding activation');
        algebra.push('bias'+locals.indexOf(id));
      }else{
        assert.equal(prior,single?'v128.load32_lane':'v128.load');
        assert(locals.length>0&&!seen.has(locals.at(-1)));
        seen.add(locals.at(-1));
        algebra.push('raw'+(locals.length-1));
      }
    }
    if(op.startsWith('i16x8.')&&op!==dot&&op!=='i16x8.splat'){
      assert(!result);
      assert(op==='i16x8.add'||op==='i16x8.sub');
      algebra.push(op==='i16x8.add'?'add':'subtract');
    }
    if(op==='i32x4.dot_i16x8_s'){
      assert(!result&&seen.size===0);
      result=reduction(parts,algebra);
    }
  }
  assert.equal(locals.length,parts.length);
  assert(result);
  return result;
}
