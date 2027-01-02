import test from 'node:test';
import assert from 'node:assert/strict';
import {verify} from '../tools/advance/verify.mjs';
test('browser early placement binds the emitted program and complete launch comparisons',async()=>{
  assert(await verify('prism/advance'));
});
