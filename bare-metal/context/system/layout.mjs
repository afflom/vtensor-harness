// AArch64 virt image ABI. Only section identities cross the model boundary.
// The linker determines every variable extent from the admitted object code.
import assert from 'node:assert/strict';

export function linker(memory) {
  const {ram,firmwarePrefix,alignment,entry,sections,domain,stacks,bankSegment,...extra}=memory;
  assert.deepEqual(extra,{});
  assert.deepEqual(domain,['firmware','linked','bank','secondary','heap']);
  assert.deepEqual(bankSegment,{type:'PT_LOAD',access:'read',
    fields:['limit','configuration','topology','length','payload']});
  assert.equal(stacks,'perAffinity');
  assert.equal(entry,'reset');
  assert.equal(alignment,16,'AAPCS64 stack alignment');
  assert.ok([ram,firmwarePrefix,ram+firmwarePrefix].every(x=>Number.isSafeInteger(x)&&x>0&&x%alignment===0));
  // The bootstrap ABI provides the admissible input section kinds. Keep
  // input selectors disjoint even when they have a common dotted prefix.
  const kinds=new Map([
    ['text.boot','load'],['text','load'],['rodata','load'],['prism.config','load'],
    ['data','load'],['got','load'],['bss','zero'],['COMMON','zero'],['prism.stack','reserve']
  ]);
  const out=['ENTRY('+entry+')','SECTIONS {','  . = 0x'+(ram+firmwarePrefix).toString(16)+';'];
  const seen=new Set();
  for(const section of sections) {
    const [name,kind,inputs]=section;
    assert.ok(section.length===3&&inputs.length&&Array.isArray(inputs)&&inputs.includes(name));
    assert.ok(!seen.has(name)&&name!=='COMMON');
    seen.add(name);
    const parts=[];
    for(const input of inputs) {
      assert.equal(kinds.get(input),kind);
      assert.ok(kinds.delete(input),'unrecognized or repeated input');
      if(input==='COMMON')parts.push('*(COMMON)');
      else if(['text.boot','prism.stack','prism.config'].includes(input))parts.push('KEEP(*(.'+input+'))');
      else {
        assert.ok(![...kinds.keys()].some(k=>k.startsWith(input+'.')),'shadowed section');
        parts.push('*(.'+input+' .'+input+'.*)');
      }
    }
    if(kind!=='load'){
      parts.unshift('. = ALIGN('+alignment+');');
      parts.push('. = ALIGN('+alignment+');');
      if(kind==='zero'){
        parts.splice(1,0,'__bss_start = .;');
        parts.push('__bss_end = .;');
      }else parts.push('__stack_top = .;');
    }
    out.push('  .'+name+(kind==='load'?'':' ALIGN('+alignment+') (NOLOAD)')+' : { '+parts.join(' ')+' }');
  }
  assert.equal(kinds.size,0,'unresolved ELF input');
  assert.equal(sections[0][0],'text');
  assert.equal(sections.at(-1)[0],'prism.stack');
  assert.deepEqual(seen,new Set(['text','rodata','prism.config','data','bss','prism.stack']));
  out.push('  /DISCARD/ : { *(.eh_frame*) }','}','');
  return out.join('\n');
}
