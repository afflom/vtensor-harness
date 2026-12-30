import assert from 'node:assert/strict';
import fs from 'node:fs';
import {record,representations,strides} from '../system/fields.mjs';

export function checkFields(spec,projection,compiled) {
  const lower=d=>representations(d,projection);
  const {table,values,fields,units}=lower(spec);
  for(const [key,source] of Object.entries({table,values,fields}))
    assert.equal(source,compiled.files[key]);
  // A rename of both the physical field and its bound use is alpha
  // equivalent. A changed traversal or orientation is observable.
  const rename=JSON.parse(JSON.stringify(spec)
      .replaceAll('"bank"', '"segment"').replaceAll('"byte"', '"octet"'));
  assert.deepEqual(lower(rename),lower(spec));
  const reordered=structuredClone(spec);
  reordered.tables[20].order.reverse();
  assert.notEqual(lower(reordered).table,table);
  const malformed=[
    d=>d.endian='big',
    d=>delete d.grids.Indexed,
    d=>d.tables[41].value[0]='uninterpreted',
    d=>d.tables[20].value[2][1].pop(),
    d=>d.tables[20].order=['part','part'],
    d=>d.tables[0].fields[0][1]=16,
    d=>d.tables[1].fields.push(['unused',8]),
    d=>d.tables[41].value[2]=['unsigned','missing'],
    d=>d.tables[20].order.pop(),
    d=>d.grids.Explicit.orientation.expansion='evenParity',
    d=>d.grids.Indexed.gain=['add',Number.MAX_SAFE_INTEGER,1],
    d=>d.grids.Indexed.selector=['unsigned','code'],
    d=>d.grids.Indexed.fields.pop(),
    d=>d.vectors.SignedSix.order.reverse(),
    d=>d.vectors.SignedSix.bias=256,
    d=>d.affine.AffineFive.planes.pop(),
    d=>d.affine.AffineFour.factor[1]=64,
    d=>d.tables[projection.domain.wire.Q8]=d.tables[0],
    d=>delete d.tables[projection.domain.wire.BF16]
  ];
  for(const edit of malformed) {
    const bad=structuredClone(spec);
    edit(bad);
    assert.throws(()=>lower(bad),String(edit));
  }
  for(const tree of [[['x',0]],[['x',1]],[['x',8],['x',8]],
    [['x',1,[['x',1,[['n',8]]]]]], [['x',1,[['a',8]]],['x',2,[['b',8]]]]])
    assert.throws(()=>record(tree));
  // Check the independent source catalog. Physical linking separately
  // checks the reordered and interleaved operand extents in emit.mjs.
  const source=JSON.parse(fs.readFileSync('../inputs/operands.json'));
  const operands=source.operands.map(({offset,bytes,format,shape})=>{
    const [width,rows=1,count=1]=shape;
    return [offset,bytes,format,width,rows,count,count===1?0:bytes/count];
  });
  assert.deepEqual(strides(units,operands),operands.map(([,n,,,rows,count])=>n/rows/count));
  const routed=operands.find(([, , , , , count])=>count>1);
  for(const [i,v] of [[0,-1],[1,routed[1]+1],[2,-1],[3,routed[3]-1],[4,0],[5,0],[6,1]]) {
    const bad=routed.slice();
    bad[i]=v;
    assert.throws(()=>strides(units,[bad]));
  }
  console.log('Verified',operands.length,'encoded operands,',units.size,'wire domains, and invalid field maps');
}
