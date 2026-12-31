// Lower one authenticated dictionary to the Linux consumer. The same
// ordinal program runs directly in the browser. The binary form is
// read-only and can be shared by the OS across service processes.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {dictionary} from './model.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

export function encode(program){
  const {units,width,dictionaryBytes}=program;
  const bytes=Buffer.alloc(dictionaryBytes);
  let cursor=0;
  const lines=[];
  for(const {name,stride,leaf} of program.entries()){
    const first=cursor;
    for(let i=0;i<units;i++){
      const key=leaf(i);
      assert.equal(bytes.write(key.slice(key.indexOf(':')+1),cursor,width,'hex'),width);
      cursor+=width;
    }
    // Names are untrusted labels, never interpolated source text.
    const pattern=Array.from(new TextEncoder().encode(name));
    assert(pattern.length&&!pattern.includes(0));
    lines.push('['+pattern+'] => Some(('+stride+', &ALL['+first/width+'..'+cursor/width+'])),');
  }
  assert.equal(cursor,bytes.length);
  const source=`pub(super) type Bound = (usize,&'static [[u8;${width}]]);
pub(super) fn catalog(name:&[u8])->Option<Bound>{
  const ALL:&[[u8;${width}]] = include_bytes!("dictionary.bin").as_chunks::<${width}>().0;
  const _:()=assert!(ALL.len()==${program.coordinates});
  match name {
    ${lines.join('\n    ')}
    _ => None
  }
}
`;
  return {source,bytes};
}

if(import.meta.main){
  const [src,path,prior]=process.argv.slice(2);
  const parent=JSON.parse(readFileSync(prior));
  const {source,bytes}=encode(dictionary);
  const updates={};
  function specialize(name,relations){
    const path=join(src,name+'.rs');
    let text=readFileSync(path,'utf8');
    const before=identity(text);
    for(const [match,to] of relations){
      assert.equal(text.split(match).length,2,'Missing or ambiguous '+name+' consumer');
      text=text.replace(match,()=>to);
    }
    updates[name]={before,after:identity(text)};
    writeFileSync(path,text);
  }
  // Borrow the static range through admission. The input descriptor is
  // the sole owner of its NUL-terminated name, copied onto the stack.
  specialize('runner',[
    [/let name=src\.name\.iter\(\)[^;]+;\s*\(name\.ends_with[^;]+?\.then_some\(name\)/,
     'let label=src.name.map(|v|v as u8);\n        leaves::catalog(label.split(|v|*v==0).next().ok_or(BackendError::InvalidTensor)?)'],
    ['execution,&name,activations.ne[2],','execution,name,activations.ne[2],']
  ]);
  specialize('leaves',[
    ['name: &[u8],','(stride, ids): Bound,'],
    ['let (stride, ids) = catalog(name).ok_or(INVALID)?;','']
  ]);
  writeFileSync(join(src,'dictionary.bin'),bytes);
  writeFileSync(join(src,'catalog.rs'),source);
  const proof={input:parent.output,contract:parent.contract,dictionary:dictionary.key,
    coordinates:dictionary.coordinates,bytes:bytes.length,binary:kappa(bytes),source:identity(source),updates};
  writeFileSync(path,JSON.stringify({...proof,output:identity(proof)},null,2)+'\n');
}
