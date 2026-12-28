import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {openOperands} from './import-trunk.mjs';
import {authenticatedHeaders} from '../src/prism/gguf-model.mjs';
import {lexicon} from '../src/prism/lexicon.mjs';
import {partition} from '../src/prism/segmentation.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {product} from '../src/prism/qwen.mjs';
const read=file=>readFileSync(join(process.argv[2],file));
const pieces=read('pieces'),cases=read('cases'),expected=read('expected');
const ends=[];
let count=0,visible=0;
for(let p=0;p<pieces.length;count++){
  const n=pieces.readUInt32LE(p);
  assert.ok(p+5+n<=pieces.length&&pieces[p+4]<=1);
  if(pieces[p+4])ends.push(count);
  if(n)visible++;
  p+=5+n;
}
const files=await openOperands(process.availableMemory());
try{
  const [{header}]=await authenticatedHeaders(files);
  const lex=lexicon(header,ends);
  assert.equal(lex.count,count);
  let offset=0;
  for(let id=0;id<count;id++){
    const {stop,bytes}=lex.piece(id);
    assert.equal(pieces.readUInt32LE(offset),bytes.length);
    assert.equal(pieces[offset+4],Number(stop));
    offset+=5;
    assert.ok(pieces.subarray(offset,offset+bytes.length).equals(bytes));
    offset+=bytes.length;
  }
  assert.equal(offset,pieces.length);
  let outputs=0,inputs=0,words=0,bytes=0;
  for(let p=0;p<cases.length;inputs++){
    const n=cases.readUInt32LE(p);
    p+=4;
    const text=cases.toString('utf8',p,p+n);
    let at=p;
    const length=expected.readUInt32LE(outputs);
    outputs+=4;
    let i=0;
    for(const id of lex.encode(text)){
      const next=expected.readUInt32LE(outputs);
      if(i>=length||id!==next)throw Error(JSON.stringify({inputs,i,id,next,length,text:text.slice(0,140)}));
      outputs+=4;
      const piece=lex.piece(id);
      assert.ok(!piece.stop&&piece.bytes.length&&cases.subarray(at,at+piece.bytes.length).equals(piece.bytes));
      at+=piece.bytes.length;
      i++;
    }
    assert.equal(i,length,'Length mismatch at '+inputs);
    p+=n;
    assert.equal(at,p);
    words+=i;
    bytes+=n;
  }
  assert.equal(outputs,expected.length);
  files.check();
  console.log(JSON.stringify({source:product.root,reference:kappa(readFileSync('tools/lexicon-reference.cpp')),
    reader:kappa(readFileSync('src/prism/gguf.mjs')),partition,binding:lex.binding,ends,count,visible,
    merges:lex.merges,tableBytes:lex.bytes,pieces:kappa(pieces),corpus:kappa(cases),expected:kappa(expected),
    inputs,words,bytes},null,2));
}finally{files.close();}
