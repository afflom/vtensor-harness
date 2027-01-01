// Compose two independently admitted projections of the same finite law.
// No target arithmetic is emitted here. A representation change may only
// replace the shared producer and its consumer together.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {derive,evidence} from '../linear-use/lower.mjs';
import {lower} from '../scaled/lower.mjs';
import {linear} from '../../prism/obligations/linear.mjs';
import {coordinates} from '../interleave/lower.mjs';
import admission from '../../prism/capabilities.json' with {type:'json'};
import baseline from '../../prism/linear-use/projection.json' with {type:'json'};

export function compose(emission,prior=baseline){
  const {v,w}=emission;
  const {guest}=bindLifecycle({...admission,validation:v,wasm:w});
  const {target,proof:p}=derive(emission);
  const {source,proof:f}=lower();
  assert.deepEqual(evidence(p),prior.linear);
  assert.deepEqual(prior,baseline);
  assert.equal(p.source,f.input);
  assert.equal(p.integer,f.key);
  for(const k of ['bounds','groups','lanes','grid'])assert.deepEqual(p[k],f[k]);
  const mask=xs=>xs.reduce((m,i)=>m|1<<i,0);
  const difference=(a,b)=>{
    const result=guest.kappa_eval(mask(a),mask(b));
    return a.filter(i=>result&(1<<i));
  };
  const {scope}=prior.plan.relation;
  const use=linear(scope,difference);
  assert.equal(use.program.key,p.decision);
  const domain=f.application.shape;
  // These are local axes of the integer contraction. The enclosing
  // column is supplied by the ordered visit, never by an integer lane.
  const missing=f.coefficient.map(c=>difference(c.axes,domain));
  assert(missing.every(axes=>axes.length===0));
  assert.deepEqual(f.dependencies[0],f.coefficient.map(c=>c.slot));
  assert.deepEqual(f.dependencies[1],[f.application.index.slot]);
  assert.deepEqual(f.coefficient[0].axes,domain);
  assert.equal(identity(source),f.output);
  assert.equal(identity(target),p.target);
  const original=readFileSync(new URL('../packed-simd.rs',import.meta.url),'utf8');
  assert(target.startsWith(original));
  const unit=target.slice(original.length);
  assert.equal(identity(original),p.source);
  const result=source+unit;
  const {bytes,words}=coordinates();
  assert.equal(f.lanes%words,0);
  // Size the fields and trailing alignment independently of the number
  // of uses. This is a type layout, not an assertion about stack spills.
  const vectors=f.lanes/words;
  const stride=v=>Math.ceil((v*f.groups*bytes+Float32Array.BYTES_PER_ELEMENT)/bytes)*bytes;
  const proof={input:p.target,output:identity(result),unit:identity(unit),shared:f.output,
    scope:use.program.key,integer:f.key,coefficient:f.coefficient,activation:f.application.index,
    bounds:f.bounds,groups:f.groups,lanes:f.lanes,words,bytes,vectors,
    preparedBytes:stride(vectors),parent:identity(prior)};
  return {source:result,proof};
}
if(import.meta.main){
  const [root,out]=process.argv.slice(2);
  const read=p=>JSON.parse(readFileSync(p));
  const path=join(root,'activations/src/simd.rs');
  const projection=read(join(root,'projection.json'));
  const {source,proof}=compose(read(join(out,'emission.json')),projection);
  assert.equal(identity(readFileSync(path,'utf8')),proof.input);
  assert.equal(identity(readFileSync(join(root,'activations/src/lib.rs'),'utf8')),projection.rows);
  writeFileSync(path,source);
  writeFileSync(join(out,'residual.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx'});
}
