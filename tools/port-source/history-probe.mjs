// Diagnostic only. A weak key records each exact source last seen on a
// particular port. No handle, key, coordinate or timestamp leaves the worker.
import {instrument,transport,clocks} from './clock.mjs';
import {replace} from '../ready/lower.mjs';
import {compile} from '../arrival/site.mjs';
import {install} from '../ready/site.mjs';
import {prelude as baseline} from '../settle/lower.mjs';
import control from '../../prism/settle/lifecycle.json' with {type:'json'};
import {registerHooks} from 'node:module';

export const metrics=['distinctBindings','revisitedBindings','interveningViews',
  'sourceFirstIssueUs','sourceReissueUs','sourceJoinIssueUs'];
const url=new URL('./lower.mjs?diagnostic',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const pass=await import(url).finally(()=>hook.deregister());
function observe(program){
  const post=program.match(/lane\.worker\.postMessage\(epoch===id\?[^;]+\);/)[0];
  program=replace(program,'proofLanes:0',metrics.map(k=>k+':0,').join('')+'proofLanes:0');
  program=replace(program,'lane={worker,pending:null}','lane={worker,pending:null,seen:new WeakMap(),reads:0}');
  program=replace(program,'task.resolve({verified:task.key,','task.resolve({origin:task.origin,verified:task.key,');
  return replace(program,post,`
    const last=lane.seen.get(source);
    const start=performance.now();
    ${post}
    const us=Math.round((performance.now()-start)*1000);
    if(last===undefined){
      stats.distinctBindings++;stats.sourceFirstIssueUs+=us;
    }else if(epoch===id){
      stats.revisitedBindings++;stats.interveningViews+=lane.reads-last;
      stats.sourceReissueUs+=us;
    }else stats.sourceJoinIssueUs+=us;
    lane.pending.origin=last===undefined?'FirstSource':epoch===id?'RevisitedSource':'JoinedSource';
    lane.seen.set(source,++lane.reads);`);
}
const extra={...pass.extra,...clocks,...Object.fromEntries(metrics.map(k=>['vtensor.source.'+k,k]))};
const prelude=format=>pass.parent.parent.bundle(format,{
  lower(name,text){
    const content=pass.lower(name,pass.parent.lower(name,text));
    if(name==='gather.mjs')return instrument(content);
    return name==='lanes.mjs'?observe(content):content;
  },
  modules(b){b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transport(pass.parent.dispatch()),loader:'js'}));}
});
export const diagnostic=()=>compile({extra,prelude});
if(import.meta.main)await install(process.argv[2],control,diagnostic,baseline);
