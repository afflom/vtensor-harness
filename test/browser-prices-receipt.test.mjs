import assert from 'node:assert/strict';
import test from 'node:test';
import {verify as basis} from '../tools/prices/basis.mjs';
import {verify} from '../tools/prices/verify.mjs';
import expected from '../prism/prices/basis.json' with {type:'json'};

test('all admitted row programs reproduce the independent finite basis and ordered rank checks',async()=>{
  assert.deepEqual(await basis(),expected);
});
test('browser calibration is bound to its published graph and independent measurements',async()=>{
  assert(await verify('prism/prices'));
});
