// Distinguish useful compact visits from calibration and from other
// winners. No instrumentation enters a timed or deliverable module.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {admitted} from '../prices/demand.mjs';
import {resolve} from '../price-scope/lower.mjs';
import {names as original,meter as previous,work} from '../price-scope/meter.mjs';
import {derive} from './lower.mjs';
const phases=['linear','shared'];
const ranks=['publish','borrow'];
const extra=[...phases,...ranks].flatMap(k=>['coefficients','products'].map(x=>k+'_'+x));
export const names=[...original,...extra];
export function meter(){
  const before=previous();
  const header=replace(before.code,', meter_fields };',', '+extra.map(n=>'meter_'+n).join(', ')+', meter_fields };');
  const {observation:{lines,outputs:[condition]}}=derive();
  const gate=lines.map(line=>replace(line,'let ','const bool ')).join('\n        ');
  const [winner]=header.match(/prism_charge\(programs\[best\][^;]+;/g);
  // Rank execution enters directly through the C tile, independently
  // of encoded quotation. Observe that call site, excluding calibration.
  const patch=readFileSync(new URL('../browser-ranks.patch',import.meta.url),'utf8');
  const source=patch.match(/^\+        if \(ranks\) \{[^]*?^\+            \}$/m)[0].replace(/^\+/gm,'');
  const instrumented=source+`\n            extern void prism_rank_charge(int,size_t,size_t,size_t);
            prism_rank_charge(base!=NULL,weight->ne[0],rows,count);`;
  const code=replace(header,winner,winner+'\n        '+gate+
    '\n        if (programs[best]==compact) prism_charge('+condition+
    ' ? meter_linear_coefficients : meter_shared_coefficients,n,rows,count);')+
    '\nextern "C" void prism_rank_charge(int publish,size_t n,size_t rows,size_t count) {'+
    ' prism_charge(publish ? meter_publish_coefficients : meter_borrow_coefficients,n,rows,count); }\n';
  return {code,source,instrumented,proof:{rank:[source,instrumented].map(x=>identity(x)),source:before.proof.source,parent:before.proof.target,target:identity(code),names}};
}
export function account(sample){
  assert.deepEqual(Object.keys(sample.support).sort(),[...names].sort());
  const support=Object.fromEntries(original.map(k=>[k,sample.support[k]]));
  const rank=Object.fromEntries(ranks.map(phase=>{
    const coefficients=sample.support[phase+'_coefficients'],products=sample.support[phase+'_products'];
    assert([coefficients,products].every(n=>Number.isSafeInteger(n)&&n>=0));
    assert(products>=coefficients&&(coefficients===0)===(products===0));
    return [phase,{coefficients,products}];
  }));
  const {routeMacs,routeCoefficients:promised}=sample.pins;
  const ranked=rank.publish.products+rank.borrow.products;
  const visits=rank.publish.coefficients+rank.borrow.coefficients;
  // A coefficient can be visited in more than one tile. Only a lower
  // bound on unique encoded demand is known until both paths join.
  const pins={...sample.pins,routeMacs:routeMacs-ranked,routeCoefficients:Math.max(0,promised-visits)};
  const encoded=work({...sample,pins,support});
  const tiles={...encoded.tiles,...rank};
  const physical=encoded.physical+visits;
  const executedProducts=encoded.executedProducts+ranked;
  assert.equal(Object.values(tiles).reduce((n,t)=>n+t.products,0),routeMacs);
  assert.equal(executedProducts,routeMacs+encoded.replayedProducts);
  assert(Number.isSafeInteger(executedProducts)&&physical>=promised&&physical<=routeMacs);
  const demand={...encoded,tiles,physical,promised,extraCoordinates:physical-promised,executedProducts};
  const totals={};
  for(const f of ['coefficients','products']){
    const sum=Object.entries(demand.tiles).filter(([k])=>k.endsWith('_compact')).reduce((n,[,t])=>n+t[f],0);
    const [linear,shared]=phases.map(p=>sample.support[p+'_'+f]);
    for(const v of [linear,shared])assert(Number.isSafeInteger(v)&&v>=0);
    assert.equal(linear+shared,sum);
    totals[f]={linear,shared};
  }
  const {linear,shared}=totals.coefficients;
  assert.equal(totals.products.linear,linear);
  assert(totals.products.shared>=shared+shared);
  if(sample.pins.transportColumns===sample.pins.transportProducts)assert.equal(shared,0);
  const {groups,lanes}=derive().proof;
  const block=groups*lanes;
  for(const n of [linear,shared])assert.equal(n%block,0);
  return {demand,totals,linearBlocks:linear/block,sharedBlocks:shared/block};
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
