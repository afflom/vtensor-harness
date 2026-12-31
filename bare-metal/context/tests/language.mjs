// A release retains exactly the public grammar observations needed to
// check the emitted constants without installing the checkpoint tables.
// The linked comparison must reproduce both the constants and the witness.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {compileLanguage,linkedLexicon} from '../system/language.mjs';

const read=p=>JSON.parse(readFileSync(p));
function decode(source) {
  const rows=new Map();
  assert.ok(source.endsWith('\n'));
  for(const row of source.slice(0,-1).split('\n')){
    const match=/^pub const ([A-Z_]+):&\[usize\]=&\[([0-9,]+)\];$/.exec(row);
    assert.ok(match,'unexpected grammar body');
    const [,name,list]=match;
    const ids=list.split(',').map(Number);
    assert.equal(ids.join(','),list);
    assert.ok(!rows.has(name),'duplicate lexical output');
    rows.set(name,ids);
  }
  return rows;
}

function observe(grammar,language){
  const source=compileLanguage(grammar,language);
  const provider=linkedLexicon(language);
  const domain=new Set([...decode(source).values()].flat());
  const pieces=[...domain].sort((a,b)=>a-b).map(id=>{
    const {stop,bytes}=provider.piece(id);
    return [id,stop,Buffer.from(bytes).toString('hex')];
  });
  return {binding:provider.binding,projection:source,pieces};
}

function verify(record,grammar,lex,expected,kappa){
  assert.deepEqual(Object.keys(record).sort(),['binding','pieces','projection']);
  assert.equal(record.binding,lex.binding);
  assert.equal(kappa(Buffer.from(record.projection)),expected,'different grammar realization');
  const rows=decode(record.projection);
  const model=read('checkpoint.json');
  assert.equal(model.root,lex.source);
  const metadata=readFileSync('src/chat_binding.rs','utf8');
  assert.equal(grammar.template,metadata.split('\n')[0].split(' ').at(-1));
  const controls=new Map([...metadata.split('#[cfg')[0].matchAll(/^pub const (\w+):usize=(\d+);$/gm)]
    .map(([,name,id])=>[name,Number(id)]));
  const ids=[...new Set([...rows.values()].flat())].sort((a,b)=>a-b);
  assert.deepEqual(record.pieces.map(([id])=>id),ids,'incomplete or extraneous piece domain');
  const dictionary=new Map();
  for(const row of record.pieces){
    assert.equal(row.length,3);
    const [id,stop,hex]=row;
    assert.ok(Number.isSafeInteger(id)&&id>=0&&id<lex.count);
    assert.equal(stop,lex.ends.includes(id));
    const bytes=Buffer.from(hex,'hex');
    assert.equal(bytes.toString('hex'),hex);
    dictionary.set(id,bytes);
  }
  const {template,...definitions}=grammar;
  assert.deepEqual([...rows.keys()].sort(),Object.keys(definitions).map(k=>k.toUpperCase()).sort());
  for(const [role,terms] of Object.entries(definitions)){
    const ids=rows.get(role.toUpperCase());
    let cursor=0;
    for(const term of terms){
      if(typeof term==='object' && Object.hasOwn(term,'control')){
        assert.deepEqual(Object.keys(term),['control']);
        const id=ids[cursor++];
        assert.ok(controls.has(term.control)&&id===controls.get(term.control),'wrong control');
        assert.equal(dictionary.get(id).length,0);
        continue;
      }
      if(typeof term!=='string'){
        assert.deepEqual(Object.keys(term),['field']);
        assert.ok(Object.hasOwn(model,term.field)&&typeof model[term.field]==='string');
      }
      const text=Buffer.from(typeof term==='string'?term:model[term.field]);
      let offset=0;
      while(offset<text.length){
        const id=ids[cursor++],bytes=dictionary.get(id);
        assert.ok(bytes?.length&&!lex.ends.includes(id),'missing ordinary piece');
        assert.ok(text.subarray(offset,offset+bytes.length).equals(bytes),'different lexical content');
        offset+=bytes.length;
      }
    }
    assert.equal(cursor,ids.length,'trailing grammar output');
  }
}

export function validateLanguage(folder,linked,expected,kappa,{full,record}){
  const file=join(folder,'language.json');
  const {grammar,language}=linked;
  assert.ok(!record||full,'capturing grammar evidence requires the linked tables');
  const candidate=full?observe(grammar,language):undefined;
  const receipt=record?candidate:read(file);
  const check=r=>verify(r,grammar,language.lex,expected,kappa);
  check(receipt);
  if(full)assert.deepEqual(receipt,candidate,'lexical table disagreement');
  for(const edit of [
    r=>r.pieces.pop(),
    r=>r.pieces.push(r.pieces[0]),
    r=>r.pieces[0][1]=!r.pieces[0][1],
    r=>r.pieces[0][2]+='00',
    r=>r.binding=null,
    r=>r.projection+='\n'
  ]){
    const changed=structuredClone(receipt);
    edit(changed);
    assert.throws(()=>check(changed),assert.AssertionError);
  }
  if(record)writeFileSync(file,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
  console.log('Verified',receipt.pieces.length,'distinct public grammar operands',
    full?'against the checkpoint tables':'by archived byte reconstruction');
  return receipt.projection;
}
