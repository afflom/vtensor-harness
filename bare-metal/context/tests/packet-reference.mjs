// Build the byte ABI in the test executable only. Join by released
// packet identity, independent of tag order and consumer names.
import {packetOracle,resolveProjection} from '../system/projections.mjs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const harness=resolve('../..');
const reference=await packetOracle(harness);
const {packets}=await resolveProjection(harness);
const names=new Set(),writes=[],reads=[];
for(const [id,eq] of packets) {
  const name=eq.copy?({binary32:'plain',nearestEvenBfloat:'bfloat'})[eq.copy]:
    eq.sums?'grouped':'symmetric';
  assert.ok(name&&!names.has(name)&&reference.has(id));
  names.add(name);
  writes.push('pub fn '+name+reference.get(id));
  reads.push('pub use super::packed::make_'+id.slice(7)+' as '+name+';');
}
console.log(['#[allow(non_snake_case,unused_parens)] mod encode {',...writes,
  '} mod typed {',...reads,'}'].join('\n'));
