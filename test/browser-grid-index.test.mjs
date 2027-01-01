import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lowerSupport} from '../prism/obligations/support.mjs';
import {lower,layout,relation} from '../tools/grid-index/lower.mjs';
import {exercise} from '../tools/grid-index/check.mjs';
import {exposure,meter,execution} from '../tools/grid-index/meter.mjs';
import {admitted} from '../tools/prices/demand.mjs';

test('signed coordinates are immutable group dependencies on both grids',()=>{
  const indexed=relation(false),explicit=relation(true);
  assert.notEqual(indexed.key,explicit.key);
  assert(!indexed.manifest.steps.some(s=>s.operation==='expand'));
  assert.equal(explicit.manifest.steps.filter(s=>s.operation==='expand').length,1);
  assert.throws(()=>relation('high'));
  explicit.manifest.steps.pop();
  assert.throws(()=>lowerSupport(explicit,[],{}),/unbound/);
  const original=readFileSync('tools/packed-simd.rs','utf8');
  const {source}=lower(original);
  const term='pub fn term(';
  assert.equal(source.slice(source.indexOf(term)),original.slice(original.indexOf(term)));
  for(const [a,b] of [['high >> i','high >> 0'],['at(1)','at(2)'],['signs[i / 2]','signs[0]'],['scale) * value','scale) + value']]){
    assert(original.includes(a));
    assert.throws(()=>lower(original.replace(a,b)));
  }
});

test('all lane addresses and differential ordered block results survive lowering',async()=>{
  const {banks,words,code,grid}=layout();
  const result=await exercise();
  assert.equal(result.addresses,banks*words*code*code);
  assert.equal(result.cases,code*(words*grid*words+2));
  assert.equal(result.originalBytes,result.candidateBytes);
});

test('one price choice or calibration owns each tile, never both',()=>{
  const {proof}=meter();
  const record={support:Object.fromEntries(proof.names.map(key=>[key,0])),
    pins:{routeCoefficients:3,routeMacs:5}};
  Object.assign(record.support,{s_compact_coefficients:1,s_compact_products:3,xxs_calibration_coefficients:2,xxs_calibration_products:2});
  assert.equal(exposure(record).s_compact.products,3);
  for(const field of proof.names){
    const other=structuredClone(record);
    other.support[field]++;
    if(field==='s_compact_coefficients'){
      assert.equal(execution(other).extraCoordinates,1);
    }else assert.throws(()=>exposure(other));
  }
  assert.equal(execution(record).extraCoordinates,0);
  assert.equal(execution(record).executedProducts,record.pins.routeMacs+execution(record).replayedProducts);
  assert.throws(()=>exposure({...record,pins:{...record.pins,routeCoefficients:4}}));
  assert.throws(()=>meter(admitted().replace('apply(it->second, out);','apply(direct, out);')));
});
