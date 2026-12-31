// The external reference's bytes and token IDs have independent content
// addresses. Consume the original input generator without retaining its
// corpus, the expected stream or a second copy of checkpoint data.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {createWriteStream,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {compilePartition,quotient} from './partition-machine.mjs';
import {verifyQuotient} from './partition-proof.mjs';
import {framing} from './partition-stream.mjs';
import {resolveProjection} from '../system/projections.mjs';
import {pathToFileURL} from 'node:url';

const root=resolve(process.env.HARNESS||'../..');
const {kappa,Blake3,toHex}=await import(pathToFileURL(join(root,'node_modules/prism-code/src/blake3.mjs')));
const {identity}=await import(pathToFileURL(join(root,'src/prism/intent.mjs')));
const decoder=join(root,'decoder');
const read=file=>JSON.parse(readFileSync(file));
const lex=read(join(decoder,'prism/lexicon.json'));
const model=read('system/decoder.json').admission.prismModel.facets.desiredState.execution;
assert.equal(identity(lex),model.relations.lexical.lexicon);
assert.equal(kappa(readFileSync(join(decoder,'tools/lexicon-reference.cpp'))),lex.reference);
assert.equal(lex.source,read('checkpoint.json').root);
const {language}=await resolveProjection(root);
const raw=compilePartition(model.runtime.lexical,language.contractions,read(join(decoder,'prism/byte-domain.json')));
const proof=quotient(raw);
verifyQuotient(raw,proof);
const {machine}=proof;
const stream=framing(machine);
const work=mkdtempSync(join(tmpdir(),'prism-vocabulary-'));
const exe=join(work,'observer'),pieces=join(work,'pieces');
const live=new Set();
function launch(binary,args,stdin='ignore'){
  const child=spawn(binary,args,{stdio:[stdin,'pipe','inherit']});
  live.add(child);
  const finished=once(child,'close').then(([code,signal])=>{
    live.delete(child);
    assert.equal(code,0,signal||'lexical observation failed');
  });
  return {child,finished};
}
function verify(stream,expected){
  const hasher=new Blake3();
  stream.on('data',part=>hasher.update(part));
  return ()=>assert.equal('blake3:'+toHex(hasher.digest()),expected);
}
try{
  execFileSync('rustc',['--edition=2021','-O','-Dwarnings','-Coverflow-checks=yes','tests/vocabulary.rs','-o',exe]);
  const vocabulary=launch(exe,['vocabulary',String(lex.count)]);
  const verifyPieces=verify(vocabulary.child.stdout,lex.pieces);
  await Promise.all([vocabulary.finished,pipeline(vocabulary.child.stdout,createWriteStream(pieces,{flags:'wx'}))]);
  verifyPieces();
  const corpus=launch(process.execPath,[join(decoder,'tools/lexical-cases.mjs'),pieces]);
  const output=launch(exe,['encode',...[lex.inputs,lex.bytes,lex.words].map(String)],'pipe');
  const verifyCases=verify(corpus.child.stdout,lex.corpus);
  const verifyTokens=verify(output.child.stdout,lex.expected);
  await Promise.all([corpus.finished,output.finished,pipeline(corpus.child.stdout,stream.transform,output.child.stdin)]);
  verifyCases();
  verifyTokens();
  const {frames,bytes,segments}=stream.report();
  assert.equal(frames,lex.inputs);assert.equal(bytes,lex.bytes);
  console.log(JSON.stringify({machine:identity(machine),segments,reference:lex.reference,binding:lex.binding,pieces:lex.pieces,
    corpus:lex.corpus,expected:lex.expected,count:lex.count,inputs:lex.inputs,words:lex.words,bytes:lex.bytes},null,2));
}finally{
  for(const child of live)child.kill();
  rmSync(work,{recursive:true,force:true});
}
