import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bind} from '../tools/platform/propose.mjs';
import {identity} from '../src/prism/intent.mjs';
import {contract} from '../tools/scoped-operand/policy.mjs';
import {scope,lower} from '../tools/scoped-operand/lower.mjs';
import {inspect} from '../tools/scoped-operand/linked.mjs';
import {compare,distinct} from '../tools/scoped-operand/history.mjs';
import request from '../prism/scoped-operand/proposal.json' with {type:'json'};
import receipt from '../prism/scoped-operand/admission.json' with {type:'json'};
import control from '../prism/coefficient-grant/rows.json' with {type:'json'};
import {dispatch,derive,reference} from '../tools/linear-use/lower.mjs';

test('a scoped trial needs every independent premise and cannot grant publication',()=>{
  const permit=bind(request,contract,receipt);
  const grants=new Map(Object.keys(contract.inputs).map(key=>[key,identity(key)]));
  const decision=permit(grants);
  assert(decision.admitted);
  assert.equal(decision.scope,'scopedTrial');
  for(const key of grants.keys()){
    const rest=new Map(grants);
    rest.delete(key);
    const missing=permit(rest);
    assert(!missing.admitted);
    assert.deepEqual(missing.missing,[key]);
  }
  const claim=structuredClone(request);
  claim.expressions.trial[0]='release';
  assert.throws(()=>bind(claim,contract,receipt));
});

test('only closed constructors lend fields and changes to ordered uses require a new lowering',()=>{
  const {proof,body,program}=lower();
  const input=dispatch(reference(),derive().proof.predicate);
  assert.equal(program.split('program!(').length,input.split('program!(').length);
  for(const [name,ty] of proof.fields)assert(body.includes(name+": &'a "+ty));
  assert(!program.includes('Block::prepare('));
  assert.throws(()=>scope(readFileSync('prism/products/rows.rs','utf8')));
  for(const altered of [
    input.replace('zip(inputs)','zip(inputs.iter().rev())'),
    input.replace('apply(sum, &weight','publish(); apply(sum, &weight'),
    input.replace('prepare(block)','prepare(blocks)'),
    input+'\nprogram!(external);'
  ])assert.throws(()=>lower(altered));
});

test('linked inspection rejects missing symbols, growth, bulk copies and escaped consumers',()=>{
  const section=op=>'  (func $visitor\n    i32x4.dot_i16x8_s\n    '+op+'\n  )';
  const names=['visitor'];
  assert.equal(inspect(section('memory.fill'),names).visitor.stats.dot,1);
  for(const op of ['memory.copy','memory.grow','call $external','call_indirect','return_call $external'])
    assert.throws(()=>inspect(section(op),names));
  assert.throws(()=>inspect(section('nop'),['another']));
  assert.throws(()=>inspect(section('nop')+'\n'+section('nop'),names));
});

test('another name for a measured image cannot establish a new result',()=>{
  for(const entry of control.modules)assert.throws(()=>distinct(entry.module));
  const fresh=structuredClone(control);
  fresh.modules[1].module='0'.repeat(64);
  assert(compare(fresh).length>0);
  for(const edit of [r=>r.pop(),r=>r[0].widths.pop(),r=>r[0].leaf=r[0].digest]){
    const attempt=structuredClone(fresh);
    edit(attempt.records);
    assert.throws(()=>compare(attempt));
  }
});
