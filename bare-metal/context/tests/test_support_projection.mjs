// The reader may change independently of the mathematical law. Challenge
// each projection against its own authority, including a new input origin
// claimed consistently by both the receipt and its decoder.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const {kappa}=await import(resolve(process.env.HARNESS||'../..','node_modules/prism-code/src/blake3.mjs'));
import {alignSupport} from './publication-flow.mjs';

function frame(value){
  const files={},artifacts={},plan={};
  for(const [name,body] of Object.entries(value)){
    const path='.local/system/'+name+'.rs';
    files[path]=body;
    artifacts[path]=kappa(Buffer.from(body));
    plan[name]={address:artifacts[path],bytes:Buffer.byteLength(body)};
  }
  const [a,b]=Object.keys(files);
  const witness={sample:{price:{op:'quote'},projections:{[a]:artifacts[a]},
    bindings:{[b]:[kappa(Buffer.from('origin')),artifacts[b]]}}};
  return {files,receipt:{artifacts,witness},planning:{artifacts:plan},
    decoder:{execution:{equivalence:{substitutions:structuredClone(witness)}}}};
}
const before=frame({left:'v1',right:'first'}),after=frame({left:'v2',right:'second'});
const changed=[];
assert.deepEqual(alignSupport(kappa,after,before,changed),before.files);
assert.deepEqual(changed.sort(),['left','right']);
assert.notDeepEqual(after.files,before.files);
assert.throws(()=>alignSupport(kappa,after,before,['left']));
const right='.local/system/right.rs';
for(const edit of [
  x=>x.files[right]+=' ',
  x=>x.planning.artifacts.right.bytes++,
  x=>x.receipt.artifacts[right]=before.receipt.artifacts[right],
  x=>x.receipt.witness.sample.bindings[right][0]=after.receipt.artifacts[right],
  x=>x.receipt.witness.sample.price.op='other',
  x=>delete x.receipt.witness.sample.projections['.local/system/left.rs']
]){
  const altered=structuredClone(after);
  edit(altered);
  altered.decoder.execution.equivalence.substitutions=structuredClone(altered.receipt.witness);
  assert.throws(()=>alignSupport(kappa,altered,before,[]));
}

// The readout runs the row kernel through the ordered reducer rather
// than the activation table. Reconcile the two consumers of a format
// from the admitted operand and actual reduced scores, including hits.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const folder=process.argv[2];
const read=name=>JSON.parse(readFileSync(name));
const report=read(join(folder,'result.json'));
const decoder=read('system/decoder.json').admission.prismModel;
assert.equal(decoder.modelKappa,report.decoder);
const {equivalence,relations}=decoder.facets.desiredState.execution;
const {formats,domain}=equivalence.substitutions.algebra.contract;
const vocabulary=relations.inputs.vocabulary+'.weight';
assert(relations.layout.readout.includes(vocabulary));
const weights=read('../inputs/operands.json').operands.filter(x=>x.name===vocabulary);
assert.equal(weights.length,1);
const [{format,shape:[width,scores]}]=weights;
const lanes=domain.width*domain.size;
function reconcile(part){
  const reduced=[...part.matchAll(/^REDUCTION scores (\d+) ticks \d+$/gm)];
  assert.equal(reduced.length,1);
  const rows=BigInt(reduced[0][1]);
  assert.equal(rows%BigInt(scores),0n);
  const totals=new Map();
  for(const [,fmt,n] of part.matchAll(/^FORMAT (\d+) rows \d+ blocks (\d+) ticks \d+$/gm)){
    assert(!totals.has(fmt));
    totals.set(fmt,BigInt(n));
  }
  for(const fmt of formats){
    const uses=[...part.matchAll(/^PLACEMENT format (\d+) shared (\d+) direct (\d+) ticks \d+ indexed (\d+) /gm)]
      .filter(m=>Number(m[1])===fmt);
    assert.deepEqual(uses.map(m=>m[2]),['0','1']);
    const placed=uses.reduce((sum,m)=>sum+BigInt(m[3])+BigInt(m[4]),0n);
    const remainder=(totals.get(String(fmt))??0n)-placed;
    if(fmt===format)assert.equal(width%lanes,0);
    assert.equal(remainder,fmt===format?rows*BigInt(width/lanes):0n,'unattributed affine work');
  }
}
let checked=0;
const runs=['board','pressure','candidate','reverse/candidate',
  ...Object.keys(report).filter(key=>/(^|\/)stream(-reverse)?$/.test(key)).map(k=>k+'/candidate')];
for(const run of runs){
  const trace=readFileSync(join(folder,run+'.log'),'utf8');
  const parts=trace.split(/^CONTINUATION reused /m).slice(1);
  assert(parts.length);
  for(const part of parts){reconcile(part);checked++;}
}
const trace=readFileSync(join(folder,'stream/candidate.log'),'utf8');
const sample=trace.split(/^CONTINUATION reused /m)[1];
assert.throws(()=>reconcile(sample.replace(/^(PLACEMENT .*? direct )(\d+)/m,
  (_,prefix,n)=>prefix+(BigInt(n)+1n))),/unattributed affine work/);
console.log('Reconciled affine and readout work over',checked,'guest requests');
