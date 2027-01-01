// Recover the admitted provider relation from its three source deltas.
// Only the resident numerical observations can be quotiented. Reading a
// clock, comparing outputs and publishing a representation are effects.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observe} from '../../prism/obligations/observation.mjs';
import {identity} from '../../src/prism/intent.mjs';

function hunks(path){
  const text=readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  const [,part]=text.split(/^\+\+\+ .*\/ggml-cpu\/ggml-cpu\.cpp\n/m);
  assert(part);
  return part.split(/^--- /m)[0].trimEnd().split(/^@@ [^\n]+\n/m).slice(1).map(block=>{
    const rows=block.replace(/\n$/,'').split('\n');
    const side=sign=>rows.filter(line=>line[0]!==sign).map(line=>line.slice(1)).join('\n');
    return {before:side('+'),after:side('-')};
  });
}
export function admitted(){
  let [{after:text}]=hunks('pages/route.patch');
  for(const path of ['tools/browser-fold.patch','tools/browser-ranks.patch']){
    for(const {before,after} of hunks(path)){
      assert.equal(text.split(before).length,2,'Unbound price input: '+path);
      text=text.replace(before,()=>after);
    }
  }
  return text.slice(text.indexOf('// Measure the complete'),text.indexOf('\n\n\n#ifdef'));
}
export function witnesses(input=admitted()){
  assert.equal(input,admitted(),'Unverified host relation');
  const visits=[...input.matchAll(/(?:double )?(\w+) \+?= measure\((\w+),(out|check\.data\(\))\);/g)];
  const sources=[['span','pinned tile'],['columns','private columns']];
  const producers=visits.map(([,id,op,output],i)=>({
    operation:op,inputs:sources.map(([name])=>name),
    signature:{args:sources.map(([,type])=>type),returns:['row'],pure:true,
      law:identity({program:op,host:identity(input)})},results:['row'+i]
  }));
  const roots=producers.flatMap(p=>p.results);
  const {key,manifest}=observe({sources,producers,roots,copy:[...sources.map(([,type])=>type),'row']});
  const programs=manifest.steps.map(step=>step.operation);
  const reference=new Set(visits.filter(m=>m[3]==='out').map(m=>m[2]));
  assert.equal(reference.size,1);
  const [incumbent]=reference;
  assert.equal(programs[0],incumbent);
  assert.deepEqual(manifest.outputs.map(id=>manifest.steps.find(s=>s.results.includes(id)).operation),visits.map(m=>m[2]));
  const rank=[...input.matchAll(/const double (\w+)=measure_rank\((true|false)\);/g)].map(m=>m[2]);
  assert.deepEqual(rank,['true','false']);
  const shape=input.match(/const shape key\(([^)]+)\);/)[1].split(',');
  return {key,shape,programs,incumbent,rank,manifest};
}
