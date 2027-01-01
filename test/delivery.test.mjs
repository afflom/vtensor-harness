import test from 'node:test';
import assert from 'node:assert/strict';
import {verify} from '../tools/extent-team/verify.mjs';
test('the deployed reader, runtime, telemetry and browser evidence agree with the Console receipt',async()=>{
  assert(await verify('prism/extent-team',true));
});
