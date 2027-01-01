import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,basename} from 'node:path';
import {build} from 'esbuild';
import {identity} from '../../src/prism/intent.mjs';
import parent from '../../prism/segments/lifecycle.json' with {type:'json'};
import {createHash} from 'node:crypto';

export const hash=s=>createHash('sha256').update(s).digest('hex');
const read=file=>readFileSync(file,'utf8');
function transform(path,artifact){
  let text=read(path);
  const change=(a,b)=>{
    assert.equal(text.split(a).length,2,String(a));
    text=text.replace(a,()=>b);
  };
  switch(basename(path)){
    case 'residency.mjs':
      change('const joins=[];', 'const joins=[];let fence;');
      change('function unlock() {','function unlock() {fence.barrier();');
      change('afterRead(f){','fence(f){if(fence)throw Error("Duplicate pool owner");fence=f;},afterRead(f){');
      change('unpin(p){','unpin(p){fence.release(p);');
      change('vacate(ptr){','vacate(ptr){fence.vacate(ptr);');
      break;
    case 'executable.mjs':
      change('executionViews(pool,resize)','executionViews(pool,resize,leases)');
      change('p.offer=offer;p.sealed=true;','p.offer=offer;p.sealed=true;leases.promote(p,old);');
      break;
    case 'gather.mjs':{
      const {record,encoded}=artifact;
      const guest='import {guest,ownership} from "../../tools/pins/owner.mjs";'+
        'const decide=guest('+JSON.stringify(record)+',Uint8Array.from(atob('+JSON.stringify(encoded)+'),c=>c.charCodeAt(0)),'+JSON.stringify(record.wasm)+');';
      change('export { receive, payloadReady };',guest+
        'export {payloadReady};export function receiveFixed(frame,name,offset,size,role){'+
        'const view=receive(frame,name,offset,size,role);'+
        'if(!decide(typeof name==="string",Number.isSafeInteger(offset)&&offset>=0,true,false).acquire)throw Error("Unbound fixed operand");return view;}');
      change('const executable=executionViews(pool,delta=>{residentBytes+=delta;});',
        'const leases=ownership(decide,pool);const executable=executionViews(pool,delta=>{residentBytes+=delta;},leases);');
      change('pool.describe(executable.stats);','pool.describe(()=>({...executable.stats(),...leases.stats()}));');
      change('  return async (name, base,','  return leases.run(async (name, base,');
      change('    pool.unlock();','');
      change('    const response = missing.length','    leases.demand(tensor,selected);\n    const response = missing.length');
      change('          payloads.set(payload,p);','          leases.publish(p,offer,payload);payloads.set(payload,p);');
      change('      const target=heap();', '      const target=heap();leases.acquire(tensor,selected,offsets,target,dest,(ranks?ranks.slots*2:offsets.length)*addressBytes);');
      change('    }\n  };\n}', '    }\n  });\n}');
      break;
    }
    default:throw Error('Unknown browser specialization');
  }
  return text;
}
export async function bundle(artifact,format='iife'){
  const edits=new Map();
  const plugins=artifact?[{name:'operand-ownership',setup(b){
    b.onLoad({filter:/\/src\/prism\/(gather|residency|executable)\.mjs$/},({path})=>{
      const contents=transform(path,artifact);
      edits.set(basename(path),identity(contents));
      return {contents,loader:'js'};
    });
  }}]:[];
  const result=await build({entryPoints:[resolve('src/prism/gather.mjs')],bundle:true,minify:true,format,
    globalName:format==='iife'?'PrismFrame':undefined,write:false,plugins});
  if(artifact)assert.deepEqual([...edits.keys()].sort(),['executable.mjs','gather.mjs','residency.mjs']);
  return result.outputFiles[0].text;
}
const marker=/^var LLAMA_CPP_WORKER_CODE = (.+);$/m;
export async function bindWorker(module,artifact){
  const prior=JSON.parse(module.match(marker)[1]);
  const source=await bundle();
  assert.equal(hash(module),parent.worker.moduleSha256);
  assert.equal(hash(prior),parent.worker.workerSha256);
  assert(prior.startsWith(source));
  const body=prior.slice(source.length);
  assert.equal(body.split('PrismFrame.receive(').length,2);
  const prelude=await bundle(artifact);
  const worker=prelude+body.replace('PrismFrame.receive(','PrismFrame.receiveFixed(');
  const next=module.replace(marker,()=> 'var LLAMA_CPP_WORKER_CODE = '+JSON.stringify(worker)+';');
  return {next,prelude,worker,proof:{modelKappa:parent.worker.modelKappa,moduleSha256:hash(next),workerSha256:hash(worker)}};
}
