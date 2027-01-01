// A previous release's numerical receipt belongs to the exact bytes it
// executed. Resolve those bytes by immutable Git object only across a
// recorded transition. No other module, even a similar one, is admitted.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const digest=b=>createHash('sha256').update(b).digest('hex');
export function historical(artifact,expected){
  const observed=digest(artifact);
  if(observed===expected)return artifact;
  const bindings=JSON.parse(readFileSync('prism/factors/lineage.json'));
  const transitions=bindings.filter(b=>b.current===observed&&b.previous===expected);
  assert.equal(transitions.length,1,'Unknown arithmetic image transition');
  const [{blob,bytes}]=transitions;
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  assert(Number.isSafeInteger(bytes)&&bytes>0);
  const previous=execFileSync('git',['cat-file','blob',blob],{maxBuffer:bytes});
  assert.equal(previous.length,bytes);
  assert.equal(digest(previous),expected);
  return previous;
}
