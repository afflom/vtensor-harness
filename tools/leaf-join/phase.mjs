// Diagnostic only. No extra clocks in either release image.
import assert from 'node:assert/strict';
export const clocks={
  'vtensor.phase.setup_us':'phaseSetupUs',
  'vtensor.phase.arrival_us':'phaseArrivalUs',
  'vtensor.phase.settle_us':'phaseSettleUs',
  'vtensor.phase.publish_us':'phasePublishUs',
  'vtensor.phase.grant_us':'phaseGrantUs',
  'vtensor.phase.experts':'phaseExperts'
};
export function instrument(input){
  const edit=(key,value)=>{
    assert.equal(input.split(key).length,2,key);
    input=input.replace(key,()=>value);
  };
  edit('return {keys,verified,hashMicros,restoreMicros:',`return {keys,verified,hashMicros,
    phases:[started,lastRead,performance.now()],restoreMicros:`);
  edit('  const tensors = new Map()',`  const timing={${Object.values(clocks).map(k=>k+':0').join(',')}};
  const tensors = new Map()`);
  edit('...ahead.stats','...ahead.stats,...timing');
  edit('    offsets=offsets.slice();',`    const entered=performance.now();
    offsets=offsets.slice();`);
  edit('      const operands=offsets.map(',`      if(role==='expert'){
        const published=performance.now();
        const [start,last,complete]=materialized?.phases??[entered,entered,entered];
        if(!(entered<=start&&start<=last&&last<=complete&&complete<=published))
          throw Error('Invalid descriptor clock');
        timing.phaseSetupUs+=Math.round((start-entered)*1000);
        timing.phaseArrivalUs+=Math.round((last-start)*1000);
        timing.phaseSettleUs+=Math.round((complete-last)*1000);
        timing.phasePublishUs+=Math.round((published-complete)*1000);
        timing.phaseExperts++;
      }
      const operands=offsets.map(`);
  const advance="if(role==='expert')ahead.extend(generation,route,offsets,stride,payloads,team,view,sources);";
  edit(advance,`if(role==='expert'){
        const issue=performance.now();
        ahead.extend(generation,route,offsets,stride,payloads,team,view,sources);
        timing.phaseGrantUs+=Math.round((performance.now()-issue)*1000);
      }`);
  return input;
}
