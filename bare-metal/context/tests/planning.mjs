// Time disjoint phases in one real compiler invocation. Verify the emitted
// bytes against the linked build before recording costs for the candidate.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {compiler,replay} from '../system/contract.mjs';
import {compileLanguage} from '../system/language.mjs';
const read=name=>readFileSync(name,'utf8');
const json=name=>JSON.parse(read(name));
const harness=resolve(process.env.HARNESS||'../..');
const timing={};
async function measure(label,work) {
  const start=process.hrtime.bigint();
  const value=await work();
  timing[label]=Number(process.hrtime.bigint()-start);
  return value;
}
const {admit,linkArithmetic,linkDecoder,kappa}=await measure('compilerAndProjection',()=>compiler(harness));
const graph=await measure('baseAndDispatch',()=>admit(json('system/console.json')));
await measure('lifecycleCompileAndReplay',()=>replay(graph,read('../inputs/products/lifecycle.rs')));
const arithmetic=await measure('arithmetic',()=>linkArithmetic(graph,json('system/arithmetic.json')));
const decoder=await measure('decoderAndPlatform',()=>linkDecoder(graph,arithmetic,json('system/decoder.json')));
// Source-only replay has no checkpoint vocabulary. It checks the core
// products. Linked replay and the independent clean rebuild require all.
const structural=process.argv[3]==='--structural';
if(!structural)decoder.files.language=await measure('lexicalLowering',()=>compileLanguage(decoder.grammar,decoder.language));
const artifacts={};
for(const [name,text] of Object.entries(decoder.files)) {
  if(!structural)
    assert.ok(text===read('.local/system/'+name+'.rs'),'unlinked projection '+name);
  const bytes=Buffer.from(text);
  artifacts[name]={bytes:bytes.length,address:kappa(bytes)};
}
const evidence={lifecycle:graph.modelKappa,arithmetic:arithmetic.id,decoder:decoder.id,artifacts};
if(process.argv[2]) {
  const {nanoseconds,...record}=json(process.argv[2]);
  if(structural) {
    const {language}=record.artifacts;
    assert.ok(language.bytes>0&&/^blake3:[0-9a-f]{64}$/.test(language.address));
    assert.ok(Number.isSafeInteger(nanoseconds.lexicalLowering)&&nanoseconds.lexicalLowering>0);
    delete record.artifacts.language;
    delete nanoseconds.lexicalLowering;
  }
  assert.deepEqual(record,evidence);
  assert.deepEqual(Object.keys(nanoseconds).sort(),Object.keys(timing).sort());
  assert.ok(Object.values(nanoseconds).every(t=>Number.isSafeInteger(t)&&t>0));
  console.log('Verified',Object.keys(artifacts).length,'compiler outputs and timing dimensions');
} else console.log(JSON.stringify({...evidence,nanoseconds:timing},null,2));
