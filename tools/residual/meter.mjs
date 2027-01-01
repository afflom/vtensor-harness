// Refine the two existing observations by their actual column support.
// Histogram storage exists only in the diagnostic image.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {admitted} from '../prices/demand.mjs';
import {resolve} from '../price-scope/lower.mjs';
import {names as original,meter as previous} from '../linear-use/meter.mjs';
import {linear} from '../../prism/obligations/linear.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const {placement,relation}=projection.plan;
const {linearAt}=linear(relation.scope,(xs,ys)=>xs.filter(i=>!ys.includes(i)));
export {linearAt};
const phases=['compact','calibration'];
const columns=placement.heights.map((_,i)=>i+1);
assert.equal(columns.length,placement.width);
const fields=phases.flatMap(k=>columns.map(n=>k+n));
export const names=[...original,...fields];

export function meter(){
  const before=previous();
  const labels=fields.map(k=>'meter_'+k).join(', ');
  let code=replace(before.code,', meter_fields };',', '+labels+', meter_fields };');
  for(const phase of phases){
    const match=phase==='compact'?/if \(programs\[best\]==compact\) prism_charge\([^;]+;/g:
      /prism_charge\([^;]*meter_s_calibration_coefficients[^;]*;/g;
    const found=code.match(match);
    assert.equal(found.length,1);
    const [site]=found;
    const offset=site.indexOf('prism_charge(');
    const charge='prism_grid_meter[meter_'+phase+columns[0]+'+count-1].fetch_add(uint64_t(n)*rows,std::memory_order_relaxed);';
    code=replace(code,site,site.slice(0,offset)+'{ GGML_ASSERT(count && count<='+placement.width+'); '+
      site.slice(offset)+' '+charge+' }');
  }
  return {...before,code,proof:{...before.proof,parent:before.proof.target,target:identity(code),names}};
}

export function histogram(sample,block){
  const {support}=sample;
  assert.deepEqual(Object.keys(support).sort(),[...names].sort());
  const pick=keys=>Object.fromEntries(keys.map(k=>[k,support[k]]));
  const buckets={};
  for(const phase of phases){
    const bins=columns.map(n=>{
      const coefficients=support[phase+n];
      assert(Number.isSafeInteger(coefficients)&&coefficients>=0&&coefficients%block===0);
      return {columns:n,coefficients,products:n*coefficients};
    }).filter(t=>t.coefficients);
    const sum=(a,key)=>a.reduce((s,t)=>s+t[key],0);
    for(const key of ['coefficients','products']){
      const expected=original.filter(k=>k.endsWith('_'+phase+'_'+key)).reduce((a,k)=>a+support[k],0);
      assert.equal(sum(bins,key),expected);
      if(phase==='compact'){
        assert.equal(sum(bins.filter(t=>linearAt(t.columns)),key),support['linear_'+key]);
        assert.equal(sum(bins.filter(t=>!linearAt(t.columns)),key),support['shared_'+key]);
      }
    }
    buckets[phase]=bins;
  }
  return {sample:{...sample,support:pick(original)},buckets};
}

if(import.meta.main){
  const [input,tiles,output,target]=process.argv.slice(2);
  const qualified=replace(readFileSync(input,'utf8'),admitted(),resolve().code);
  assert.equal(readFileSync('qualified.cpp','utf8'),qualified);
  const {code,proof,source,instrumented}=meter();
  writeFileSync(target,replace(readFileSync(tiles,'utf8'),source,instrumented),{flag:'wx'});
  writeFileSync(output,replace(qualified,resolve().code,code),{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}
