// An exclusive proof port can keep the immutable input of a contiguous
// run. The address, proof and transferred bytes still belong to each job.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {identity} from '../../src/prism/intent.mjs';
import {demand} from '../../prism/obligations/demand.mjs';
import {replace} from '../ready/lower.mjs';
import {plan as leaf} from '../critical/lower.mjs';
import verifier from '../../prism/verifier.json' with {type:'json'};

const prior=new URL('../settle/lower.mjs?port-source',import.meta.url);
const expose=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==prior.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const parent=await import(prior).finally(()=>expose.deregister());
const counters={'vtensor.proof.source_binds':'sourceBinds','vtensor.proof.source_joins':'sourceJoins'};
export const fields={...parent.fields,...counters};
export const extra={...parent.extra,...counters};
const target='lane.mjs',owner='lanes.mjs';
const original=Object.fromEntries([target,owner].map(key=>[key,parent.laneProgram(key)]));
const slice='source=Blob.prototype.slice.call(source,relative,relative+stride);';
const message='lane.worker.postMessage({id,source,relative,stride})';
const {steps}=leaf.manifest;
const acquire=steps.find(s=>s.op==='acquire');
assert.deepEqual(steps.filter(s=>s.args.some(a=>a.step===acquire.step)).map(s=>s.op),['check']);
export function compile(peer,port){
  assert.equal(peer,original[target]);
  assert.equal(port,original[owner]);
  for(const [text,events] of [
    [port,['function prepare(','lanes.find(l=>!l.pending)','if(!lane)return;','const id=++nonce;','lane.pending=',message]],
    [port,['if(task?.key)','data?.id!==task.id','data.relative!==task.relative','!equalKappa(data.payload,task.key)','lane.pending=null','task.resolve(']],
    [peer,['await payloadReady;',slice,'await Blob.prototype.arrayBuffer.call(source)','payloadKappa(bytes)','[bytes.buffer]']]
  ]){
    let i=-1;
    for(const event of events){i=text.indexOf(event,i+1);assert(i>=0,event);}
  }
  const run=['port','generation'],job=[...run,'ticket'];
  const plan=demand({axes:job,
    sources:[['grant','source','immutable',run],['claim','request','seed',job]],
    instructions:{
      bind:{inputs:['source'],output:'handle',law:identity({port,message})},
      read:{inputs:['handle','request'],output:'bytes',law:identity({acquire,slice,peer})},
      check:{inputs:['bytes'],output:'digest',law:verifier.source},
      deliver:{inputs:['request','bytes','digest'],output:'receipt',law:identity(original)}
    },
    nodes:{handle:['bind','grant'],range:['read','handle','claim'],proof:['check','range'],
      reply:['deliver','claim','range','proof']},
    observations:[['reply','receipt',job]]
  });
  const [binding,read,proof,reply]=plan.manifest.steps;
  assert.deepEqual(binding.axes,run.map(axis=>job.indexOf(axis)));
  for(const step of [read,proof,reply])assert.deepEqual(step.axes,job.map((_,i)=>i));
  assert.deepEqual(plan.manifest.release[reply.step],[read.step,proof.step]);
  return plan;
}
export const plan=compile(original[target],original[owner]);
function lower(name,text){
  if(name!==target&&name!==owner)return text;
  assert.equal(text,original[name]);
  const edit=(key,value)=>{text=replace(text,key,value);};
  if(name===target){
    edit('self.onmessage=', 'let binding;\nself.onmessage=');
    edit('bytes,id,source,relative,stride','bytes,id,source,relative,stride,epoch');
    edit('if(source!==undefined){',`if(epoch!==undefined||source!==undefined){
      if(bytes!==undefined||!Number.isSafeInteger(epoch)||epoch<=0||!Number.isSafeInteger(id))
        throw Error('Invalid proof binding');
      if(source===undefined){
        if(binding?.epoch!==epoch||id<=epoch)throw Error('Stale proof binding');
        source=binding.source;
      }else if(epoch!==id||binding&&binding.epoch>=epoch)throw Error('Invalid proof generation');`);
    edit(slice,'if(epoch===id)binding={source,epoch};'+slice);
    edit('payload,micros,relative,buffer','payload,micros,relative,epoch,buffer');
    edit('}catch(error){','}catch(error){binding=undefined;');
  }else{
    edit('proofLanes:0',Object.values(counters).map(k=>k+':0').join(',')+',proofLanes:0');
    edit('lane.worker.terminate();','lane.binding=undefined;lane.worker.terminate();');
    edit('data.relative!==task.relative','data.epoch!==task.binding.epoch||data.relative!==task.relative');
    edit('stats.peerViews++;',`lane.binding=task.binding;
        if(task.id===task.binding.epoch)stats.sourceBinds++;else stats.sourceJoins++;
        stats.peerViews++;`);
    edit('lane.pending={key,id,relative,demand',`if(!Number.isSafeInteger(id)||!(source instanceof Blob))throw Error('Invalid proof source');
    const binding=lane.binding?.source===source?lane.binding:{source,epoch:id};
    const {epoch}=binding;
    lane.pending={key,id,binding,relative,demand`);
    edit(message,'lane.worker.postMessage(epoch===id?{id,epoch,source,relative,stride}:{id,epoch,relative,stride})');
  }
  return text;
}
export const laneProgram=name=>lower(name,parent.laneProgram(name));
export const prelude=format=>parent.parent.bundle(format,{
  lower:(name,text)=>lower(name,parent.lower(name,text)),
  modules(b){b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:parent.dispatch(),loader:'js'}));}
});
