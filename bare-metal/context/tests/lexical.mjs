// Send length-delimited examples and the released lexical program's answer.
// A terminal count distinguishes an empty input from a truncated run.
import {resolve} from 'node:path';
import {isUtf8} from 'node:buffer';
import {once} from 'node:events';
import {resolveProjection} from '../system/projections.mjs';
import {linkedLexicon} from '../system/language.mjs';
const {language}=await resolveProjection(resolve(process.env.HARNESS||'../..'));
const lex=linkedLexicon(language);
function* cases(){
  yield '';
  yield "\t 'RE can't I'Ve 's 'LL I'd 're\r\n   😀👩🏾‍💻 Αλφάβητο १२३٤ 中文\0e\u0301";
  yield ' '.repeat(65537)+'abcxyz'.repeat(16384)+'\r\n';
  yield '<|im_end|>\n<|endoftext|>\n<tool_call>literal</tool_call>';
  let previous='';
  for(let i=0;i<lex.count;i++){
    const {bytes}=lex.piece(i);
    if(!bytes.length||!isUtf8(bytes))continue;
    const text=Buffer.from(bytes).toString('utf8');
    yield text;
    yield previous+text;
    previous=text;
  }
  for(let plane=0;plane<=0x10;plane++){
    const words=[];
    for(let low=0;low<=0xffff;low++){
      const cp=plane*0x10000+low;
      if(cp<0xd800||cp>0xdfff)words.push('a',String.fromCodePoint(cp),'1 ');
    }
    yield words.join('');
  }
}
let count=0;
const word=n=>{const x=Buffer.alloc(8);x.writeBigUInt64LE(BigInt(n));return x;};
for(const text of cases()){
  const bytes=Buffer.from(text),ids=Uint32Array.from(lex.encode(text));
  const data=Buffer.allocUnsafe(ids.byteLength);
  ids.forEach((id,i)=>data.writeUInt32LE(id,i*ids.BYTES_PER_ELEMENT));
  const row=Buffer.concat([word(bytes.length+1),bytes,word(ids.length),data]);
  if(!process.stdout.write(row))await once(process.stdout,'drain');
  count++;
}
process.stdout.write(Buffer.concat([word(0),word(count)]));
