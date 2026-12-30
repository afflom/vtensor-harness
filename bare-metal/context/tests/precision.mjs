// Drive the actual lowering over both sides of each physical boundary.
// The same fixture runs against an independent scalar target and AVX2.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {integers} from '../system/integer.mjs';
import {runtimeCompiler} from '../system/contract.mjs';

const {kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
const {facets}=JSON.parse(readFileSync('system/decoder.json')).admission.prismModel;
const spec=facets.desiredState.execution.integer;
const byteProduct=128n**2n;
const maxGain=2**31-1;
const block=32;
const capacity=Number((2n**31n-1n)/byteProduct/BigInt(block))*block;
const groups=Number((2n**63n-1n)/byteProduct/BigInt(block)/BigInt(maxGain));
const trials=[
  [block,8,31,'i32','output'],
  [block,8,1024,'i64','group'],
  [block,groups,maxGain,'i64','group'],
  [block,groups+1,maxGain,'i128','group'],
  [capacity,1,1,'i32','output'],
  [capacity+block,1,1,'i64','instruction'],
  [capacity+2*block,3,maxGain,'i128','instruction']
];
const tests=trials.map(([width,groups,gain,type,join],i)=>{
  const domains=[
    {basis:'pair',lanes:width,integer:{groups:1}},
    ...['parityGrid','signedGrid'].map(basis=>({basis,lanes:width*groups,integer:{groups,gain}}))
  ];
  const {source,evidence}=integers(spec,domains,kappa);
  const plan=evidence.get('signedGrid');
  assert.equal(plan.result,type);
  assert.equal(plan.join,join);
  return [
    'mod trial'+i+' {use super::*;',
    'const GROUP_SIZE:usize='+width+'; const GROUPS:usize='+groups+'; const GAIN:i32='+gain+';',
    'type Pair=[Lane;GROUP_SIZE/V];',
    source,
    readFileSync('tests/precision.rs','utf8'),
    '}'
  ].join('\n');
});
console.log(tests.join('\n'));
console.log('pub fn check_precision(){'+tests.map((_,i)=>'trial'+i+'::check();').join('')+'}');
