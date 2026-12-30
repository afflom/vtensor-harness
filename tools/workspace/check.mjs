// Run from the generated native source tree. A returned reservation can
// unblock a new consumer without asserting any work by the current one.
import assert from 'node:assert/strict';
import {sequences} from '../../src/native/sequences.mjs';
const graphs=new EventTarget();
const signal=new AbortController().signal;
let available=false,closed=false;
const pool=sequences({graphs},()=>available?{ready:Promise.resolve({}),close(){closed=true;}}:undefined);
const long=await pool.acquire(signal);
const next=pool.acquire(signal);
assert.equal(pool.queued,1);
available=true;
graphs.dispatchEvent(new Event('capacity'));
assert.equal(pool.queued,0);
const short=await next;
assert.equal(pool.status().sequences.length,2);
assert.equal(pool.status().sequences[0].computation.graphs,0);
await short.release();
assert(closed&&pool.busy);
await long.release();
assert(!pool.busy);
