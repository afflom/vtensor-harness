import {readFileSync,writeSync} from 'node:fs';
import {isUtf8} from 'node:buffer';

// Input cases depend only on observed vocabulary bytes and Unicode's
// scalar domain. No Prism tokenization guides the external reference.
function* cases(pieces){
  yield '';
  yield 'const subtract = (left, right) =>';
  yield "def fib(n):\n    a, b = n,";
  yield "'LL we'd I'M\t\t\n\r\n  I'Ve ओम् Cafe\u0301\r\n";
  yield 'Добрый день!\n中文分词。👩🏾‍💻 / १२३٤\0\ufeff';
  yield '<|im_end|>\n<|endoftext|>\n<tool_call>literal</tool_call>';
  yield ' '.repeat(65537)+'abcxyz'.repeat(16384)+'\r\n';
  let previous='';
  for(let p=0;p<pieces.length;){
    const n=pieces.readUInt32LE(p),raw=pieces.subarray(p+5,p+5+n);
    p+=5+n;
    if(!n||!isUtf8(raw))continue;
    const text=raw.toString('utf8');
    yield text;
    yield previous+text;
    previous=text;
  }
  // Use Unicode planes as independent fixtures to keep reference memory
  // proportional to a plane. This is not an inference or tokenizer limit.
  for(let base=0;base<=0x10ffff;base+=0x10000){
    const codes=[];
    for(let cp=base;cp<base+0x10000;cp++){
      if(cp>=0xd800&&cp<=0xdfff)continue;
      codes.push('a',String.fromCodePoint(cp),'1 ');
    }
    yield codes.join('');
  }
}
function write(bytes){
  for(let p=0;p<bytes.length;)p+=writeSync(1,bytes,p);
}
const length=Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT);
for(const text of cases(readFileSync(process.argv[2]))){
  const bytes=Buffer.from(text);
  length.writeUInt32LE(bytes.length);
  write(length);
  write(bytes);
}
