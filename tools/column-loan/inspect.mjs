import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {traffic} from '../../prism/obligations/column-loan.mjs';
import {linked} from '../linear-use/linked.mjs';
import {account} from '../linear-use/meter.mjs';
import {counts} from '../residual/verify.mjs';
import {histogram} from '../residual/meter.mjs';
import {read} from '../headers/verify.mjs';

const parent='prism/linear-use', historical='prism/residual';
const factor=read(historical,'residual'),layout=read(historical,'layout');
const text=dir=>readFileSync(dir+'/compact.wat','utf8');
const sections=wat=>wat.trimEnd().split(/(?=^  \(func )/m);
function stack(section){
  const frames=[...section.matchAll(/global\.get (\d+)\s+i32\.const (\d+)\s+i32\.sub\s+local\.tee \d+\s+global\.set \1\b/g)];
  assert.equal(frames.length,1);
  const size=Number(frames[0][2]);
  assert(Number.isSafeInteger(size)&&size>0);
  return size;
}

// Only static sites and stack reservations are properties of a binary.
// Demand lives on a particular execution, independently of its layout.
export function inspect(wat,sites,base,wasm){
  const control=text(parent);
  const before=linked(control,sites,base);
  const bodies=sections(wat);
  assert.equal(bodies.length,before.length);
  const result=before.map(({symbol,single},i)=>{
    const body=bodies[i];
    const earlier=sections(control)[i];
    const name='(func $'+symbol+' ';
    assert(body.trimStart().startsWith(name)&&earlier.trimStart().startsWith(name));
    const count=key=>body.split('\n').filter(line=>line.trim().split(/\s+/)[0]===key).length;
    const stats={module:wasm,symbol,copies:count('memory.copy'),loads:count('v128.load'),
      stores:count('v128.store'),dots:count('i32x4.dot_i16x8_s')};
    assert.deepEqual(stats,sites.find(r=>r.module===wasm&&r.symbol===symbol));
    assert.equal(stats.copies,0);
    assert.equal(stats.dots,single.dots+factor.vectors);
    const copies=[...earlier.matchAll(/i32\.const (\d+)\s+memory\.copy/g)];
    assert.equal(copies.length,1);
    const copyBytes=Number(copies[0][1]);
    assert.equal(copyBytes,layout.originalBytes-factor.bytes);
    return {symbol,copyBytes,previous:stack(earlier),current:stack(body),body:identity(body)};
  });
  assert.equal(sites.length,2*result.length);
  return result;
}

export function exposure(task,sites){
  // These width counts were observed in the instrumented residual run.
  // A winner can change with timing, so never attribute them to a new run.
  const record=read(historical,'exposure-'+task);
  const {sample,buckets}=histogram(record,factor.groups*factor.lanes);
  const trace=account(sample);
  const {blocks,fold,expand,dependent}=counts(factor,trace,layout);
  const [size]=sites.map(s=>s.copyBytes);
  assert(sites.every(s=>s.copyBytes===size));
  const uses=dependent/(factor.groups*factor.lanes);
  const {graph,price}=traffic();
  const control=price({blocks,uses,extent:size,transfer:size});
  const candidate=price({blocks,uses,extent:factor.groups*factor.vectors*factor.bytes,transfer:0});
  return {source:identity(record),widths:identity(buckets),relation:graph.key,
    blocks,uses,fold,expand,dependent,control,candidate};
}
