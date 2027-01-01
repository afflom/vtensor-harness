import {learning} from '../../prism/obligations/learning.mjs';
import assert from 'node:assert/strict';
import {compileGate} from '../column-domain/resolve.mjs';
import {select} from '../column-domain/settle.mjs';
import {evaluate as prior} from '../cut-price/observe.mjs';
import {settlement} from '../cut-price/settlement.mjs';
import {fold} from '../../prism/obligations/visits.mjs';
import {derive} from './lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
export {verifySample} from '../cut-price/observe.mjs';

// A single slow launch can dominate both means. Re-evaluate with each
// adjacent pair withheld, never using the withheld result as a substitute
// for the measurement of all launches.
export function sensitivity(workloads){
  const exposures={};
  for(const [task,runs] of Object.entries(workloads)){
    assert(runs.length>2&&runs.length%2===0);
    const trials=[];
    for(let start=0;start<runs.length;start+=2){
      assert.notEqual(runs[start].candidate,runs[start+1].candidate);
      const remaining=runs.filter((_,i)=>i!==start&&i!==start+1);
      trials.push(select({[task]:remaining}).observations);
    }
    exposures[task]=trials;
  }
  return exposures;
}

export function evaluate(sample,rows){
  const basis=prior(sample,rows);
  const workloads=Object.fromEntries(Object.entries(rows).map(([task,runs])=>[task,
    runs.map(({worker,elapsedMs,readyMs,wallMs})=>({candidate:worker.workerSha256===basis.candidate,elapsedMs,readyMs,wallMs}))]));
  const {alternatives}=derive();
  const profiles=[false,true].map(port=>alternatives.filter(a=>port||!a.needsPort).map(a=>a.mode));
  const methods=alternatives.map(a=>a.mode);
  const {program,bound}=learning(methods,profiles);
  const opportunity={program:program.key,methods,profiles,estimates:{}};
  for(const [task,records] of Object.entries(rows)){
    opportunity.estimates[task]=records.flatMap(({worker,pins,usage})=>{
      if(worker.workerSha256!==basis.candidate)return [];
      assert.equal(usage.cached,0);
      const completed=Object.fromEntries(methods.map(m=>[m,pins[m+'Joins']]));
      return [bound(completed,pins.pricedJoins)];
    });
    const sum=k=>opportunity.estimates[task].reduce((n,x)=>n+x[k],0);
    assert.equal(sum('joins'),basis.admission.coverage[task].joins);
    assert.equal(sum('fills'),basis.admission.coverage[task].observing);
  }
  const withheld=sensitivity(workloads);
  const comparisons={fresh:basis.observations};
  for(const [task,trials] of Object.entries(withheld)){
    for(const [i,measure] of trials.entries()){
      for(const {clock,control,candidate} of measure){
        const scope=clock==='elapsedMs'?'inferenceMs':clock;
        const expected=basis.sensitivity[task].omitOne[scope][i];
        // Means computed from deltas and from clock totals round separately.
        const scale=workloads[task].reduce((sum,r)=>sum+r[clock],0);
        assert(Math.abs(candidate-control-expected)<=Number.EPSILON*scale*workloads[task].length);
      }
      comparisons[task+'-without-'+i]=measure;
    }
  }
  const robust=compileGate(comparisons)(comparisons);
  const authority=settlement(robust,basis.routes);
  const promote=authority.eligible;
  assert(!promote||basis.promote);
  return {...basis,opportunity,withheld,robust,authority,promote,selected:promote?basis.candidate:basis.control};
}

// Independent physical oracle over all residues around the strip boundary.
// The comparison concerns coefficient visits, not how a dispatcher prices
// a particular row, nor the number of worker instructions.
export function witness(){
  const {work,generated}=derive();
  const {width}=projection.plan.placement;
  assert.deepEqual(fold(work,width),generated);
  const run=Function('columns','raw','rank',generated.init+generated.accumulate+'return {'+generated.fields+'};');
  const cases=[];
  for(const [raw,rank] of [[true,false],[true,true],[false,true]]){
    for(let columns=1;columns<=width*2+1;columns++){
      const expected={direct:0,shared:0,writers:0,readers:0,written:0,borrowed:0};
      for(let j=0;j<columns;j+=width){
        const n=Math.min(width,columns-j);
        if(!raw){expected.readers++;expected.borrowed+=n;}
        else if(rank&&!j){expected.writers++;expected.written+=n;}
        else if(n===1)expected.direct++;
        else expected.shared++;
      }
      const observed=run(columns,raw,rank);
      assert.deepEqual(observed,expected);
      cases.push([columns,raw,rank,observed]);
    }
  }
  return cases;
}
