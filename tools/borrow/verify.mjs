// Qualify actual projection uses and the full matrix of publication,
// direct and resident row checks independently of elapsed time.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {plan as inherited} from './inherit.mjs';
import original from '../../prism/packed-comparison.json' with {type:'json'};

const text=path=>readFileSync(path,'utf8');
const read=(dir,name)=>JSON.parse(text(join(dir,name+'.json')));
export function arithmetic(log){
  const checked={},measurements=[];
  for(const line of log.trim().split('\n')){
    const [grid,rows,blocks,width,...times]=line.split(' ');
    assert(Object.hasOwn(original.checked,grid));
    if(rows==='checked'){
      assert(!Object.hasOwn(checked,grid)&&!width);
      checked[grid]=Number(blocks);
    }else{
      const pair=JSON.parse(times.join(' '));
      assert.equal(pair.length,4);
      assert(pair.every(n=>Number.isSafeInteger(n)&&n>0));
      measurements.push({shape:[grid,+rows,+blocks,+width],pair});
    }
  }
  assert.deepEqual(checked,original.checked);
  const source=text('tools/check-packed.rs');
  const widths=JSON.parse(source.match(/for width in (\[.*?\])/)[1]);
  const sizes=[...source.match(/for \(rows, blocks\) in (\[.*?\])/)[1].matchAll(/\((\d+), (\d+)\)/g)];
  const expected=Object.keys(checked).flatMap(grid=>widths.flatMap(width=>
    sizes.map(([,rows,blocks])=>[grid,+rows,+blocks,width])));
  assert(expected.length);
  assert.deepEqual(measurements.map(m=>m.shape),expected);
  return {checked,measurements};
}
export function joins(measurements,results){
  // One complete set and one withdrawal per participant. An empty set
  // issues no read. Each of the two admitted views must agree bit for bit.
  const views=['Encoded','Resident'];
  const expected=measurements.map(({shape})=>{
    const [,rows,blocks,width]=shape;
    const sets=1+(width>1?width:0);
    return {shape,traversals:views.length*rows*blocks*sets,
      reductions:views.length*rows*(width+width*(width-1))};
  });
  assert.deepEqual(results,expected);
  return {views,results};
}
export function activity(teams){
  const result=[];
  for(const phase of teams.order){
    for(const {graphs,projections,input,output} of teams[phase]){
      assert.equal(projections.length,graphs);
      const totals={};
      for(const {counts,memory} of projections){
        assert.equal(counts.operands,0);
        assert.equal(counts.plans+counts.plansReused,counts.projections);
        assert(memory.liveBytes<=memory.peakPayloadBytes&&memory.peakPayloadBytes<=memory.grantBytes);
        for(const key of ['operandsReused','plans','plansReused','references','prepared','hits']){
          const n=counts[key];
          assert(Number.isSafeInteger(n)&&n>=0);
          totals[key]=(totals[key]??0)+n;
        }
      }
      assert(totals.operandsReused>0&&totals.references>0);
      result.push({phase,input,output,totals});
    }
  }
  assert.deepEqual(teams.order,['overlap','isolated']);
  return result;
}
export async function plan(dir,file){
  const graph=await inherited(dir,file);
  const bind=(id,value,...requires)=>{
    graph.steps.push({id,payloadKappa:identity(value),requires});
    return id;
  };
  const schedule=read(dir,'emission').validation.prismModel.facets.desiredState.execution.schedule;
  const files=['native/borrow/lower.mjs','native/borrow/lower.sh','native/borrow/check.mjs','native/borrow/state.mjs',
    'tools/check-packed.rs','tools/demand/stage.mjs','tools/borrow/build.sh','tools/borrow/qualify.sh',
    ...['prepare','bind','inherit','fixtures','joins','materialize','provider','state','upgrade','verify'].map(f=>'tools/borrow/'+f+'.mjs')];
  const source=bind('activation-grant',[schedule.borrow,files.map(f=>[f,identity(text(f))])],'linux-publication');
  const lanes=arithmetic(text(join(dir,'borrow.log')));
  const rows=bind('native-lanes',lanes,source);
  const shared=bind('ordered-consumers',joins(lanes.measurements,read(dir,'joins')),rows,'physical-lifetimes');
  bind('borrowed-activations',activity(read(dir,'result').teams),shared,'active-delivery','numerical-sharing','restart');
  return graph;
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action,file]=process.argv.slice(2);
  if(action==='issue'){
    assert(file);
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,file)));
  }
  console.log(await verify(dir));
}
