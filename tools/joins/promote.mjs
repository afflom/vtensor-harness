import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {compare} from './compare.mjs';
import {verifySample} from './observe.mjs';
import incumbent from '../../prism/ready/lifecycle.json' with {type:'json'};

// A request beginning at a warm provider and a request including startup
// have different clocks. Without an authorized workload mix, compare
// each separately. Never buy a regression with bytes or a nested wait.
export function decision(workloads){
  const observations=[],regressions=[];
  let improved=false;
  assert(Object.keys(workloads).length);
  for(const [workload,rows] of Object.entries(workloads)){
    const groups=[false,true].map(which=>rows.filter(row=>row.candidate===which));
    assert(groups[0].length>0&&groups[0].length===groups[1].length);
    for(const clock of ['elapsedMs','wallMs']){
      const [control,candidate]=groups.map(group=>group.reduce((sum,row)=>{
        assert(Number.isFinite(row[clock])&&row[clock]>0);
        return sum+row[clock];
      },0)/group.length);
      const item={workload,clock,pairs:groups[0].length,control,candidate};
      observations.push(item);
      if(candidate>control)regressions.push({workload,clock});
      if(candidate<control)improved=true;
    }
  }
  return {promote:improved&&!regressions.length,regressions,observations};
}
export function evaluate(sample,pairs,prefill){
  verifySample(sample);
  const workloads={generation:compare(pairs,sample),prefill:compare(prefill,sample,true,'prefill')};
  const verdict=decision(workloads);
  const control=incumbent.worker.workerSha256,candidate=sample.worker.workerSha256;
  return {...verdict,control,candidate,selected:verdict.promote?candidate:control};
}
if(import.meta.main){
  const read=name=>JSON.parse(readFileSync(join(process.argv[2],name+'.json')));
  const result=evaluate(read('lifecycle'),read('pairs'),read('prefill'));
  console.log(JSON.stringify(result,null,2));
  if(!result.promote)process.exitCode=1;
}
