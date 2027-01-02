// A separate, untimed module for successful closed visitors. Charge each
// executed instruction on its own control path. Bulk lengths come off the
// operand stack unchanged. No observer enters either browser worker.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';

export function charge(op){
  if(op==='memory.copy'||op==='memory.fill')return {field:op.split('.')[1],dynamic:true};
  const match=/^[ifv](\d+)\.(load|store)(?:(\d+)(?:x(\d+))?)?(?:_[a-z]+)?$/.exec(op);
  if(match){
    const [,type,field,bits,lanes]=match;
    const amount=Number(bits??type)*Number(lanes??1)/8;
    assert(Number.isSafeInteger(amount)&&amount>0);
    return {field,amount};
  }
  assert(!/load|store|^memory\.|call/.test(op),op);
  if(op==='i8x16.shuffle')return {field:'shuffle',amount:1};
  if(op==='i32x4.dot_i16x8_s')return {field:'dot',amount:1};
}

export function instrument(section,memory){
  const [header,...lines]=section.trimEnd().split('\n');
  const [,id,args]=header.match(/^  \(func \$(\w+) .*?(\(param [^)]*\))\s*$/);
  const variables=new Set(),helpers=new Set(),globals=new Set();
  const body=lines.map(line=>{
    const [op,operand]=line.trim().split(/\s+/);
    if(op==='global.get'||op==='global.set'){
      globals.add(operand);
      return op+' $__stack_pointer';
    }
    if(op==='call'){
      assert.match(line.trim(),/^call \$"?core::panicking::/);
      return 'unreachable';
    }
    const effect=charge(op);
    if(!effect)return line;
    const {field,amount,dynamic}=effect;
    variables.add(field);
    if(dynamic){
      helpers.add(field);
      return 'call $count_'+field+'\n'+line;
    }
    const add=(key,n)=>{
      variables.add(key);
      return 'global.get $'+key+' i64.const '+n+' i64.add global.set $'+key+'\n';
    };
    if(field==='load'||field==='store'){
      const prefix=op.startsWith('v128.')?'vector':'scalar';
      return add(prefix+'_'+field,1)+add(field,amount)+line;
    }
    return add(field,amount)+line;
  }).join('\n');
  assert.equal(globals.size,1);
  const stack=[...globals][0];
  // wasm-tools may print a numeric global. Require a single stack frame
  // rooted at the same global on entry and restoration.
  const operations=lines.map(s=>s.trim()).filter(s=>s&&!s.startsWith('(local'));
  const entry=operations.indexOf('global.get '+stack);
  assert(entry>=0&&operations[entry+2]==='i32.sub');
  assert(operations.filter(op=>op==='global.set '+stack).length>=2);
  const meters=[...variables].map(key=>'(global $'+key+' (export "'+key+'") (mut i64) (i64.const 0))');
  const functions=[...helpers].map(k=>'(func $count_'+k+' (param i32) (result i32) global.get $'+k+
    ' local.get 0 i64.extend_i32_u i64.add global.set $'+k+' local.get 0)');
  const page=new WebAssembly.Memory({initial:1}).buffer.byteLength;
  const frame=Number(operations[entry+1].match(/^i32.const (\d+)$/)[1]);
  assert(frame>0);
  const limit=memory.shared?' '+memory.maximum+' shared':'';
  const wat=['(module','(import "env" "memory" (memory '+memory.minimum+limit+'))',
    '(global $__stack_pointer (export "stack") (mut i32) (i32.const '+page+'))',...meters,...functions,
    '(func (export "'+id+'") '+args,body,')'].join('\n');
  return {wat,id,pages:Math.ceil(frame/page),origin:identity(section.trimEnd()),variables:[...variables]};
}
