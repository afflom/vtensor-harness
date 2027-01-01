// Choose the owner of the immutable view from its one physical reader.
// Keep allocation, proof, consumer authority and publication in the sealed parent.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {plan,project,transportSource,extra as prior,fields as inherited} from '../critical/lower.mjs';

export const extra={...prior,'vtensor.transport.peer_views':'peerViews',
  'vtensor.transport.peer_view_bytes':'peerViewBytes'};
export const fields={...inherited,...extra};
const {steps}=plan.manifest;
const acquire=steps.find(s=>s.op==='acquire');
const check=steps.find(s=>s.op==='check');
assert(acquire&&check&&check.args[0].step===acquire.step);
assert.deepEqual(steps.filter(s=>s.args?.some(a=>a.step===acquire.step)),[check]);
assert.deepEqual(acquire.axes,check.axes);

// Expose the previous passes without changing sealed historical inputs.
const parent=new URL('../critical/lower.mjs?dispatch',import.meta.url);
const compiler=new URL('../ready/lower.mjs?dispatch',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url===parent.href)return {...result,source:Buffer.from(result.source).toString()+'\nexport {base};'};
  if(url!==compiler.href)return result;
  const lane="specialize('lane.mjs',readFileSync('tools/pins/lane.mjs','utf8'))";
  const source=replace(Buffer.from(result.source).toString(),lane,"extend.lower('lane.mjs',"+lane+")");
  return {...result,source:source+'\nexport {specialize};'};
}});
const [{base},{prelude:bundle,specialize}]=await Promise.all([import(parent),import(compiler)])
  .finally(()=>hook.deregister());

const physical=transportSource();
const [declaration,expression]=physical.match(/const blob=(Blob\.prototype\.slice\.call\(source\.source,relative,relative\+stride\));/);
const open=expression.replace('source.source','source');
export function dispatch(source=physical){
  assert.equal(source,physical);
  // The promise and its accounting remain at the original causal edge.
  // Only the leaf's read owner evaluates the source projection.
  const create=declaration+'stats.openedViews++;stats.openedBytes+=stride;';
  const request='const promise=inflight?inflight.catch(error=>({error})):request(blob);';
  const begin=source.indexOf(create),end=source.indexOf(request);
  assert(begin>=0&&begin<end);
  const before=source.slice(begin,end);
  const delegated=replace(replace(before,create,''),'team.prepare(key,blob)',
    'team.prepare(key,source.source,relative,stride)');
  source=replace(source,before+request,delegated+
    'const promise=inflight?inflight.catch(error=>({error})):request('+expression+');'+
    'stats.openedViews++;stats.openedBytes+=stride;');
  return source;
}
function lower(name,text){
  if(name==='lane.mjs'){
    text=replace(text,'bytes,id,source','bytes,id,source,relative,stride');
    text=replace(text,'if(source){',`if(source!==undefined){
      if(!(source instanceof Blob)||!Number.isSafeInteger(relative)||relative<0||
         !Number.isSafeInteger(stride)||stride<=0||relative%stride||relative>source.size-stride)
        throw Error('Invalid proof coordinate');
      source=${open};`);
    text=replace(text,'bytes.byteLength!==source.size','bytes.byteLength!==stride');
    return replace(text,'payload,micros,buffer','payload,micros,relative,buffer');
  }
  text=base.lower(name,text);
  if(name==='gather.mjs')return project(text);
  if(name!=='lanes.mjs')return text;
  text=replace(text,'proofLanes:0','peerViews:0,peerViewBytes:0,proofLanes:0');
  text=replace(text,'function prepare(key,source)','function prepare(key,source,relative,stride)');
  text=replace(text,'{key,id,size:source.size,resolve,reject}','{key,id,relative,size:stride,resolve,reject}');
  text=replace(text,'postMessage({id,source})','postMessage({id,source,relative,stride})');
  text=replace(text,'data.buffer.byteLength!==task.size','data.relative!==task.relative||data.buffer.byteLength!==task.size');
  return replace(text,'stats.concurrentProofJobs++;',
    'stats.peerViews++;stats.peerViewBytes+=task.size;stats.concurrentProofJobs++;');
}
export function laneProgram(name){
  assert(['lane.mjs','lanes.mjs'].includes(name));
  return lower(name,specialize(name,readFileSync(new URL('../pins/'+name,import.meta.url),'utf8')));
}
export function prelude(format){
  return bundle(format,{lower,modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
  }});
}
