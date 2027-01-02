import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {instrument} from './meter.mjs';

test('Meter follows taken branches and preserves runtime copy and fill lengths',()=>{
  const sample=`  (func $trial (;1;) (param i32)
    global.get $__stack_pointer
    i32.const 16
    i32.sub
    global.set $__stack_pointer
    global.get $__stack_pointer
    i32.const 16
    i32.add
    global.set $__stack_pointer
    local.get 0
    if
      i32.const 0
      i32.const 42
      local.get 0
      memory.fill
      local.get 0
      i32.const 0
      local.get 0
      memory.copy
    end
  )`;
  const {wat}=instrument(sample,{minimum:1,shared:false});
  const bytes=execFileSync('wasm-tools',['parse','-'],{input:wat});
  const memory=new WebAssembly.Memory({initial:1});
  const {exports:{trial,copy,fill}}=new WebAssembly.Instance(new WebAssembly.Module(bytes),{env:{memory}});
  trial(0);
  assert.equal(fill.value,0n);
  trial(7);
  assert.equal(copy.value,7n);
  assert.equal(fill.value,7n);
  assert(new Uint8Array(memory.buffer,0,14).every(n=>n===42));
  assert.throws(()=>instrument(sample.replace('memory.fill','call $other')));
});
