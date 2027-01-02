import test from 'node:test';
import assert from 'node:assert/strict';
import {verify} from '../tools/destination/verify.mjs';
test('browser destination placement binds the emitted program and complete launch comparisons',async()=>{
  assert(await verify('prism/destination'));
});
