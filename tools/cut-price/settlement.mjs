// A lower elapsed time does not identify the cause. An adaptive
// comparison requires an actual choice among measured alternatives.
// Retain the clocks even when the economic claim is unresolved.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {proofProgram} from '../../prism/obligations/resolution.mjs';

export function settlement(gate,workloads){
  const facts=new Map(),rules=[];
  function input(claim,evidence){
    if(evidence!==undefined)facts.set(claim,identity(evidence));
    return rules.push({claim,law:null,deps:null})-1;
  }
  const required=[input('latency',gate.eligible?gate:undefined)];
  const coverage={};
  for(const [name,rows] of Object.entries(workloads)){
    const runs=rows.filter(r=>r.candidate);
    assert(runs.length);
    const result=coverage[name]={joins:0,priced:0,observing:0};
    for(const {completed,priced} of runs){
      assert([completed,priced].every(n=>Number.isSafeInteger(n)&&n>=0)&&priced<=completed);
      result.joins+=completed;
      result.priced+=priced;
      result.observing+=completed-priced;
    }
    assert(Object.values(result).every(Number.isSafeInteger));
    // An empty scope has no alternative to settle. No empirical cut-off.
    if(result.joins)required.push(input('priced/'+name,result.priced?runs:undefined));
  }
  const root=rules.push({claim:'admissible',law:'complete clocks and exercised comparisons',deps:required})-1;
  const {plan}=proofProgram(rules)(facts);
  const missing=plan.supports[plan.references[root]].map(i=>rules[i].claim);
  const eligible=!plan.residual.includes(root);
  assert.equal(eligible,missing.length===0);
  return {program:plan.program,coverage,eligible,missing};
}
