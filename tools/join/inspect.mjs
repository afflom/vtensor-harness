// Inspect the packaged code, independently of both source generation and
// timing. Disassembly equality is a structural check, not a numerical proof.
import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export function folds(path){
  const nm=execFileSync('nm',['-CS',path],{encoding:'utf8',maxBuffer:Infinity});
  const bodies={};
  for(const [,start,size,mode] of nm.matchAll(/^([a-f0-9]+) ([a-f0-9]+) . .*::packed::fold::<(true|false)>$/gm)){
    const at=parseInt(start,16),bytes=parseInt(size,16);
    const code=execFileSync('objdump',['-d','-C','--no-show-raw-insn','--start-address='+at,
      '--stop-address='+(at+bytes),path],{encoding:'utf8'}).split('\n')
      .filter(s=>/^\s+[0-9a-f]+:\s/.test(s)).map(s=>s.replace(/-?0x[0-9a-f]+\(%rip\)/,'(rip)').split('#')[0].trim());
    assert(!Object.hasOwn(bodies,mode)&&code.length);
    bodies[mode]={bytes,instructions:code.length,normalized:sha(code.join('\n'))};
  }
  assert.deepEqual(Object.keys(bodies).sort(),['false','true']);
  return {artifact:sha(readFileSync(path)),bodies};
}

// Binaryen emits one instruction per line. Track actual enclosing loops
// rather than using instruction count as a proxy for dynamic work.
export async function rank(path){
  const child=spawn('wasm-dis',[path,'--all-features'],{stdio:['ignore','pipe','inherit']});
  const exit=once(child,'close');
  const lines=[],stack=[],swizzles=[],dots=[];
  let inside=false;
  for await(const line of createInterface({input:child.stdout})){
    if(/^ \(func /.test(line))inside=line.startsWith(' (func $prism_rank_row ');
    if(!inside)continue;
    const depth=line.search(/\S/);
    while(stack.length&&depth<=stack.at(-1).depth)stack.pop();
    const op=line.trimStart().split(' ')[0];
    if(op==='(loop')stack.push({depth,id:lines.length});
    if(op==='(i8x16.swizzle'||op==='(i32x4.dot_i16x8_s'){
      const visits=op==='(i8x16.swizzle'?swizzles:dots;
      visits.push(stack.map(s=>s.id));
    }
    lines.push(line);
  }
  assert.equal((await exit)[0],0);
  assert(swizzles.length&&dots.length);
  for(const visits of [swizzles,dots])for(const path of visits)assert.deepEqual(path,visits[0]);
  return {artifact:sha(readFileSync(path)),body:sha(lines.join('\n')),
    swizzles:swizzles.length,dots:dots.length,producer:swizzles[0],consumer:dots[0]};
}
