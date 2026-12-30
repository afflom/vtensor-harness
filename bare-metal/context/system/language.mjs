// Resolve the immutable parts of the text grammar with the released
// lexical executable. User text is the only dynamic tokenization input.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

export function compileLanguage(grammar,language) {
  const provider=linkedLexicon(language);
  const {lex}=language;
  const model=JSON.parse(readFileSync('checkpoint.json'));
  const words={};
  const metadata=readFileSync('src/chat_binding.rs','utf8');
  assert.equal(grammar.template,metadata.split('\n')[0].split(' ').at(-1));
  for(const [,name,id] of metadata.split('#[cfg')[0].matchAll(/^pub const (\w+):usize=(\d+);$/gm)) {
    const piece=provider.piece(Number(id));
    assert.equal(piece.bytes.length,0);
    assert.equal(piece.stop,lex.ends.includes(Number(id)));
    words[name]=Number(id);
  }
  function expand(item) {
    if(typeof item==='string')return [...provider.encode(item)];
    if(item.field==='systemPrompt')return [...provider.encode(model.systemPrompt)];
    assert.ok(Object.hasOwn(words,item.control),'unknown dialogue control');
    return [words[item.control]];
  }
  const result=[];
  for(const key of ['start','next','reply']) {
    const ids=grammar[key].flatMap(expand);
    assert.ok(ids.length && ids.every(i=>i<provider.count));
    result.push('pub const '+key.toUpperCase()+':&[usize]=&['+ids.join(',')+'];');
  }
  return result.join('\n')+'\n';
}

export function linkedLexicon(language) {
  const pins=JSON.parse(readFileSync('checks/generated.json'));
  const tables={};
  for(const [name,Type] of Object.entries({pieces:Uint8Array,offsets:Uint32Array,single:Uint32Array,
    order:Uint32Array,terminal:Uint8Array,pairs:BigUint64Array,rank:Uint32Array,output:Uint32Array})) {
    const file=name+'.bin', bytes=readFileSync('.local/'+file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),pins[file],'unbound lexical table '+file);
    const value=new Type(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
    tables[name]=name==='pairs'?Float64Array.from(value,Number):value;
  }
  const {lex,executable}=language;
  const model=JSON.parse(readFileSync('checkpoint.json'));
  assert.equal(model.root,lex.source);
  const provider=executable(lex.binding,tables);
  assert.equal(provider.count,lex.count);
  return provider;
}
