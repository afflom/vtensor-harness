// Diagnostic module only. Charge exactly one logical tile to calibration
// or to the actual price winner. Do not observe inside timed comparisons.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {admitted,witnesses} from '../prices/demand.mjs';
import {replace} from '../ready/lower.mjs';
const plan=witnesses();
const [_,condition,first,last]=admitted().match(/auto compact = (.+) \? prism_compact_(\w+) : prism_compact_(\w+);/);
const codecs=[first,last];
const phases=codecs.flatMap(codec=>['calibration',...plan.programs].map(p=>codec+'_'+p));
const fields=['coefficients','products'];
export const names=phases.flatMap(k=>fields.map(f=>k+'_'+f));
export function meter(input=admitted()){
  assert.deepEqual(witnesses(input),plan);
  const line='        apply(it->second, out);';
  const end='    // The measured result is already the exact answer for this tile.';
  const [compact]=input.match(/    auto compact = .*;/g);
  const slot=p=>'('+condition+' ? meter_'+first+'_'+p+'_coefficients : meter_'+last+'_'+p+'_coefficients)';
  const branch=plan.programs.map(p=>'it->second=='+p+' ? '+slot(p)+' : ').join('');
  const hit=`${line}
    ${compact}
        prism_charge(${branch}meter_fields,n,rows,count);`;
  const withHits=replace(input,line,hit);
  const program=replace(withHits,end,end+'\n    prism_charge('+slot('calibration')+',n,rows,count);');
  const code=`#include <atomic>
namespace {
enum { ${names.map(k=>'meter_'+k).join(', ')}, meter_fields };
static std::atomic<uint64_t> prism_grid_meter[meter_fields]{};
static void prism_charge(size_t field,size_t n,size_t rows,size_t count) {
    GGML_ASSERT(field<meter_fields);
    const uint64_t coefficients=uint64_t(n)*rows;
    prism_grid_meter[field].fetch_add(coefficients,std::memory_order_relaxed);
    prism_grid_meter[field+1].fetch_add(coefficients*count,std::memory_order_relaxed);
}
}
extern "C" EMSCRIPTEN_KEEPALIVE double prism_dispatch_observation(size_t i) {
    GGML_ASSERT(i<meter_fields);
    return double(prism_grid_meter[i].load(std::memory_order_relaxed));
}
${program}`;
  return {code,proof:{names,source:identity(input),target:identity(code),binding:plan.key}};
}
export function exposure(row){
  const {support:s,pins:p}=row;
  assert.deepEqual(Object.keys(s).sort(),[...names].sort());
  const result={};
  for(const phase of phases){
    const coefficients=s[phase+'_coefficients'],products=s[phase+'_products'];
    assert([coefficients,products].every(x=>Number.isSafeInteger(x)&&x>=0));
    assert(products>=coefficients&&(coefficients===0)===(products===0));
    result[phase]={coefficients,products};
  }
  const parts=Object.values(result);
  assert.equal(parts.reduce((n,r)=>n+r.products,0),p.routeMacs);
  // The reader charges a coordinate once per disclosed expert. Separate
  // column ranges can charge the same coordinate in several physical tiles.
  assert(parts.reduce((n,r)=>n+r.coefficients,0)>=p.routeCoefficients);
  return result;
}
export function execution(row){
  const tiles=exposure(row);
  const sum=(list,key)=>list.reduce((n,item)=>n+item[key],0);
  const physical=sum(Object.values(tiles),'coefficients');
  const promised=row.pins.routeCoefficients;
  const priced=codecs.map(k=>tiles[k+'_calibration']);
  const pricedProducts=sum(priced,'products');
  const evaluations=plan.manifest.outputs.length+plan.rank.length;
  const replayedProducts=pricedProducts*(evaluations-1);
  const result={promised,physical,extraCoordinates:physical-promised,
    pricedProducts,evaluations,replayedProducts,executedProducts:row.pins.routeMacs+replayedProducts};
  for(const value of Object.values(result))assert(Number.isSafeInteger(value)&&value>=0);
  return result;
}
if(import.meta.main&&process.argv[2]==='--report'){
  const row=JSON.parse(readFileSync(process.argv[3]));
  console.log(JSON.stringify({tiles:exposure(row),work:execution(row)},null,2));
}else if(import.meta.main){
  const [input,output]=process.argv.slice(2);
  const {code,proof}=meter();
  writeFileSync(output,replace(readFileSync(input,'utf8'),admitted(),code),{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}
