import assert from 'node:assert/strict';
import {account} from '../packed-order/account.mjs';
import {coordinates} from '../interleave/lower.mjs';

// A dot combines two signed factors per output lane. A widening multiply
// consumes one source pair per result lane. The two domains are distinct
// even when both bodies return the same ordered sums.
export function classify(rows,sites,meter,law){
  const {words}=coordinates();
  const normalized=structuredClone(meter);
  const work=rows.modules.map(()=>({terms:0,dots:0,wordMul:0,signedLoad:0}));
  for(const [i,arms] of normalized.visits.entries()){
    const {width}=rows.records[i];
    for(const [arm,series] of arms.entries())for(const [column,sample] of series.entries()){
      const terms=width*(column+1);
      const {dot,wordMul=0,signedLoad=0}=sample;
      assert([wordMul,signedLoad,dot].every(n=>Number.isSafeInteger(n)&&n>=0));
      if(arm===0){
        assert.equal(dot*words,terms);
      }else{
        assert.equal(dot*law.products,terms*law.scaledDots);
        assert.equal(wordMul*words,terms);
        assert(signedLoad>=2*wordMul);
        // The volume checker expects groups of "words" original input
        // products. Preserve actual instruction counts in work and meter.
        sample.dot=wordMul;
      }
      delete sample.wordMul;
      delete sample.signedLoad;
      work[arm].terms+=terms;
      work[arm].dots+=dot;
      work[arm].wordMul+=wordMul;
      work[arm].signedLoad+=signedLoad;
    }
  }
  const {visits,sums}=account(rows,sites,normalized);
  for(const group of Object.values(sums))for(const cases of Object.values(group))for(const sample of cases){
    sample.products=sample.dot*words;
    delete sample.dot;
  }
  assert.equal(work[0].terms,work[1].terms);
  return {visits,work,sums};
}
