// Generate paired native vectors from the admitted checkpoint dimensions.
// All results are first checked against the independent guest or scalar path.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
import {planeCases} from './plane-vectors.mjs';
const records=[],chunks=[];
for(const {input,weights,width,expected} of planeCases()){
  assert.equal(input.length,expected.length);
  records.push([width,weights.length,input.length].join(' '));
  for(const array of [input,weights,expected])chunks.push(Buffer.from(array.buffer,array.byteOffset,array.byteLength));
}
assert.ok(records.length);
writeFileSync(join(process.argv[2],'dimensions'),records.join('\n'));
writeFileSync(join(process.argv[2],'vectors'),Buffer.concat(chunks));
