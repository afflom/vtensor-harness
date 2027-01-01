// Observe exactly one demand per tile in a separate image. A concurrent
// reader arriving before publication performs only the admitted row.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {admitted} from '../prices/demand.mjs';
import {meter as counters,execution,exposure,names as tileNames} from '../grid-index/meter.mjs';
import {resolve} from './lower.mjs';

const acquisitions=['bindings','publications','pending','bindingCoefficients','bindingProducts','geometries'];
export const names=[...tileNames,...acquisitions];
export function meter(){
  const {code,proof}=resolve();
  const {programs,incumbent}=proof;
  const [_,condition,first,last]=code.match(/auto compact = (.+) \? prism_compact_(\w+) : prism_compact_(\w+);/);
  const slot=p=>'('+condition+' ? meter_'+first+'_'+p+'_coefficients : meter_'+last+'_'+p+'_coefficients)';
  const winner=programs.map(p=>'programs[best]=='+p+' ? '+slot(p)+' : ').join('')+'meter_fields';
  const header=counters().code.split(admitted().split('\n')[0]);
  assert.equal(header.length,2);
  let body=code;
  const after=(anchor,index)=>{
    body=replace(body,anchor,anchor+'\n    prism_charge('+index+',n,rows,count);');
  };
  after('apply('+incumbent+',out);',slot(incumbent));
  after('local.mean[best]+=(time-local.mean[best])/double(++local.visits[best]);',winner);
  after('shared.admitted.store(true,std::memory_order_release);',slot('calibration'));
  const tick=k=>'prism_grid_meter[meter_'+k+'].fetch_add(1,std::memory_order_relaxed);';
  const insert=(anchor,expr)=>{body=replace(body,anchor,anchor+'\n    '+expr);};
  insert('claimant=binding.second;',tick('bindings')+
    '\n    prism_grid_meter[meter_geometries].store(prism_proofs.size(),std::memory_order_relaxed);'+
    '\n    prism_charge(meter_bindingCoefficients,n,rows,count);');
  insert('apply('+incumbent+',out);',tick('pending'));
  insert('shared.admitted.store(true,std::memory_order_release);',tick('publications'));
  const target=replace(header[0],', meter_fields };',
    ', '+acquisitions.map(k=>'meter_'+k).join(', ')+', meter_fields };')+body;
  return {code:target,proof:{names,source:proof.target,target:identity(target)}};
}

export function work(sample){
  const {proof}=resolve();
  assert.deepEqual(Object.keys(sample.support).sort(),[...names].sort());
  const pick=keys=>Object.fromEntries(keys.map(k=>[k,sample.support[k]]));
  const acquisition=pick(acquisitions);
  for(const v of Object.values(acquisition))assert(Number.isSafeInteger(v)&&v>=0);
  const {bindings,publications,bindingProducts,bindingCoefficients}=acquisition;
  const row={...sample,support:pick(tileNames)};
  const tiles=exposure(row);
  const {physical,promised,extraCoordinates,pricedProducts,evaluations}=execution(row);
  const sum=phase=>Object.entries(tiles).filter(([key])=>key.endsWith('_'+phase))
    .reduce((n,[,tile])=>n+tile.coefficients,0);
  const calibrated=sum('calibration');
  assert(calibrated>=publications&&calibrated<=bindingCoefficients);
  assert(acquisition.pending<=sum(proof.incumbent));
  assert.equal(publications,acquisition.geometries);
  assert(publications>0&&publications<=bindings&&bindings<=sample.workers*publications);
  assert(bindingProducts>=pricedProducts&&bindingProducts<=sample.pins.routeMacs);
  assert(bindingCoefficients>=bindings&&bindingCoefficients<=physical);
  assert(bindingProducts-pricedProducts>=bindingCoefficients-calibrated);
  assert.equal(bindingCoefficients===calibrated,bindings===publications);
  assert.equal(bindingProducts===pricedProducts,bindings===publications);
  const eliminatedByScope=(bindingProducts-pricedProducts)*(proof.evaluations-1);
  const eliminatedByEquivalence=bindingProducts*(proof.original-proof.evaluations);
  assert.equal(evaluations,proof.original);
  const replayedProducts=pricedProducts*(proof.evaluations-1);
  const executedProducts=sample.pins.routeMacs+replayedProducts;
  assert(Number.isSafeInteger(executedProducts));
  return {physical,promised,extraCoordinates,pricedProducts,evaluations:proof.evaluations,
    acquisition,eliminatedByEquivalence,eliminatedByScope,replayedProducts,executedProducts,tiles};
}
if(import.meta.main){
  const [input,output]=process.argv.slice(2);
  const {code,proof}=meter();
  const original=readFileSync(input,'utf8');
  const qualified=replace(original,admitted(),resolve().code);
  assert.equal(readFileSync('qualified.cpp','utf8'),qualified);
  writeFileSync(output,replace(qualified,resolve().code,code),{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}
