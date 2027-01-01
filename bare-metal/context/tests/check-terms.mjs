// Replay term bindings from the input relation, independently of scheduling.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../../../src/prism/intent.mjs';
const [rows,terms,program]=JSON.parse(readFileSync(0,'utf8'));
assert.equal(identity([rows,terms]),program);
for(const [i,row] of rows.entries()){
  if(terms[i]===null)continue;
  const id=identity(['judgment',row.claim]);
  const tag=row.seed===null?'variable':'given';
  const expression=row.deps===null?[tag,id,row.seed]:
    ['apply',id,row.law,row.deps.map(p=>terms[p])];
  assert.equal(identity(expression),terms[i]);
}
