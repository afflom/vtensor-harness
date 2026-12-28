// Decode every independent run with the admitted checkpoint vocabulary.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {filenames} from './probe-browser.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const [decoder,path]=process.argv.slice(2);
const report=JSON.parse(readFileSync(path));
const decode=tokens=>execFileSync(decoder,[filenames[0]],{
  input:tokens.join(' ')+'\n',stdio:['pipe','pipe','inherit']
}).toString('utf8');
const input=[...report.head,...report.tail];
assert.equal(decode(input),report.dialogue);
const answers=[report.replay,report.restored,report.selected].map(run=>{
  const tokens=run.events.filter(e=>e.id!=='prefix').map(e=>e.token);
  const transcript=decode([...input,...tokens]);
  assert.ok(transcript.startsWith(report.dialogue));
  return {tokens,text:transcript.slice(report.dialogue.length)};
});
for(const a of answers)assert.deepEqual(a,answers[0]);
console.log(JSON.stringify({source:kappa(readFileSync('tools/frontier-text.cpp')),
  report:identity(report),...answers[0]},null,2));
