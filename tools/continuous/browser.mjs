// Specialization of the snapshot boundary for the admitted checkpoint.
// The proof describes the complement of all individually addressed leaves.
// Dense proofs are scoped to one immutable snapshot, never a path or file size.
import {dictionary} from '../../native/continuous/model.mjs';
import {measure} from '../../src/prism/weights.mjs';
import {equalKappa} from '../../src/prism/simd.mjs';
import catalog from '../../prism/experts.json' with {type:'json'};
import manifest from '../../prism/qwen.json' with {type:'json'};
import graph from '../../prism/harness-model.json' with {type:'json'};

const {paging}=graph.facets.desiredState.execution;
const attestations=new WeakMap();
const fixed=catalog.shards.map(shard=>shard.fixed);
export async function verifyExtents(blobs,source,expected,signal){
  if(source!==catalog||expected.root!==dictionary.root||expected.count!==dictionary.units||
      expected.catalog!==paging.catalog||blobs.length!==dictionary.fixed.length)
    throw Error('Unbound operand dictionary');
  let verifiedBytes=0;
  for(const [i,blob] of blobs.entries()){
    signal?.throwIfAborted();
    if(!(blob instanceof Blob)||blob.size!==manifest.shards[i].bytes)
      throw Error('Wrong checkpoint extent');
    const previous=attestations.get(blob);
    if(previous?.index===i){
      verifiedBytes+=previous.bytes;
      continue;
    }
    const dense=new Blob(dictionary.fixed[i].map(([start,end])=>Blob.prototype.slice.call(blob,start,end)));
    const {bytes,kappa}=await measure(dense.stream(),dense.size,signal);
    signal?.throwIfAborted();
    if(!equalKappa(kappa,fixed[i]))throw Error('Qwen fixed extent identity mismatch');
    // File snapshots may be invalidated by the backing filesystem.
    if(Object.getPrototypeOf(blob)===Blob.prototype)attestations.set(blob,{index:i,bytes});
    verifiedBytes+=bytes;
  }
  return {experts:new Map(Array.from(dictionary.entries(),e=>[e.name,e])),
    verifiedBytes,catalog:expected.catalog};
}
