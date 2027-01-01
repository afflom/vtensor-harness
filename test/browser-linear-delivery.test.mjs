import test from 'node:test';
import assert from 'node:assert/strict';
import {verify} from '../tools/linear-use/delivery.mjs';

test('Prism binds the selected arithmetic to the deployed host, exact continuation and withdrawal',async()=>{
  assert(await verify('prism/linear-use',true));
});
