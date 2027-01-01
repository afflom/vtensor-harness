// A separating pair certifies a dependency without reading any model row.
// Signs, group factors and all other coordinates stay fixed in each pair.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';

export function witnesses(table,lanes){
  assert(Number.isSafeInteger(lanes)&&lanes>0&&table.length%lanes===0);
  const vectors=Array.from({length:table.length/lanes},(_,i)=>[...table.subarray(i*lanes,(i+1)*lanes)]);
  return Array.from({length:lanes},(_,axis)=>{
    const representatives=new Map();
    for(const [id,row] of vectors.entries()){
      const key=row.filter((_,i)=>i!==axis).join(',');
      const prior=representatives.get(key);
      if(prior!==undefined){
        const delta=row[axis]-vectors[prior][axis];
        if(delta)return {axis,prior,id,delta};
      }
      representatives.set(key,id);
    }
    throw Error('No isolated coordinate witness for '+axis);
  });
}

export function disclosure(run,domain){
  const grid=readFileSync(new URL('../../prism/products/grid.bin',import.meta.url));
  const lanes=Uint32Array.BYTES_PER_ELEMENT;
  const entries=Uint8Array.of(-1)[0]+1;
  const boundary=lanes*entries;
  const indexed=grid.subarray(0,boundary);
  const explicit=grid.subarray(boundary,-entries/2);
  assert.equal(explicit.length,boundary*2);
  const {support:s,pins:p}=run;
  const blocks=p.routeCoefficients/domain.width;
  assert(Number.isSafeInteger(blocks)&&blocks>=p.transportProducts&&blocks<=s.blocks);
  // All applications have support, so even the union over columns leaves
  // no empty coefficient block. Do not infer this from an average density.
  assert.equal(s.empty,0,'Need a per-operand union when some inputs vanish');
  assert.equal(run.firstReadBytes,run.localBytes);
  assert.equal(run.firstVisitBytes,run.localBytes);
  assert.equal(run.firstVerifyBytes,run.localBytes);
  assert.equal(run.localBytes+run.rowProofReads,run.sourceBytes);
  return {grid:identity([...grid]),indexed:witnesses(indexed,lanes),explicit:witnesses(explicit,lanes),
    demandedBlocks:blocks,applications:s.blocks,coefficientBytes:run.firstReadBytes,proofBytes:run.rowProofReads};
}
