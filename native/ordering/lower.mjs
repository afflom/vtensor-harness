// Import the same released ordering program as the board. Its source
// compiler also verifies that the emitted Rust equals the released Rust.
import {resolveProjection} from '../../bare-metal/context/system/projections.mjs';
import graph from '../../bare-metal/context/system/decoder.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';

export function specialize(rank,{admission,surface}=graph){
  const {modelKappa,...model}=admission.prismModel;
  assert(admission.complete && admission.semanticValid && !admission.contradictions.length);
  assert.equal(modelKappa,identity(model));
  assert.equal(surface.modelKappa,modelKappa);
  const {relations}=model.facets.desiredState.execution;
  assert.equal(rank.key,relations.rank);
  assert.equal(identity(rank.rust),relations.rankProgram);
  const priority=['maximum','minimum'];
  assert.equal(identity({score:'finite binary32',ordinal:'distinct uint32',priority}),rank.key);

  // Only the order algebra has a polymorphic score port. The decoder's
  // finite-input guards must never handle masks, infinities or NaNs.
  const start=rank.rust.indexOf('#[inline]\nfn precedes(');
  const end=rank.rust.indexOf('pub fn indexed(');
  assert(start>=0 && end>start);
  const order=rank.rust.slice(start,end);
  // Treat all score occurrences uniformly, including borrowed score views.
  // The adapter supplies the complement of the certified ascending key so
  // that the same maximum/least-ordinal relation covers either direction.
  const source=order.replace(/\bf32\b/g,'u32');
  const contract={relation:rank.key,program:relations.rankProgram,
    domain:'complement of Verdant row key',specialization:identity(source)};
  return {source,contract};
}

if(import.meta.main){
  const [target,record]=process.argv.slice(2);
  const {rank}=await resolveProjection(process.cwd());
  const {source,contract}=specialize(rank);
  const adapter=readFileSync(new URL('prefix.rs',import.meta.url),'utf8');
  writeFileSync(join(target,'prefix.rs'),source+adapter);
  writeFileSync(record,JSON.stringify({...contract,realization:identity(source+adapter)},null,2)+'\n');
}
