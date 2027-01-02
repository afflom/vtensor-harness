// Bind the existing numerical trial to the same file chooser and generated
// placement adapter as the chat application. Never patch the worker.
import {fields} from '../pins/telemetry.mjs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
const [,arm,task,,folder]=process.argv.slice(2);
assert(arm==='candidate'&&folder&&['prefill','stream','gap','damage','lifecycle'].includes(task));
const url=new URL('../cover/trial.mjs?ordered',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit("import {lower} from './site.mjs';","import {lower} from '../ordered/lower.mjs';");
  edit("const {compiled,binding}=candidate?lower(original,read('layout'),read('cover')):{compiled:original,binding:prior.binding};",
    "const compiled=original,{binding}=lower();");
  const a=s.indexOf('  if(folder){'),b=s.indexOf("  edit('const snapshot",a);
  assert(a>0&&b>a);
  s=s.slice(0,a)+`  const dir='examples/main/.build/ui/apps/chat/src/lib/wllama/';
  const routes=['ordered-source','image-source','package-source','volume','checkpoint-stages'];
  assert.equal(readFileSync(join(build,dir,'ordered-source.mjs'),'utf8'),lower().adapter);
  edit("'/runtime.js': 'esm/index.js',",routes.map(k=>JSON.stringify('/'+k+'.mjs')+':'+JSON.stringify(dir+k+'.mjs')+',').join('')+"'/runtime.js': 'esm/index.js',");
  edit('<input type=file multiple>','<input type=file webkitdirectory>');
  edit('setInputFiles(filenames)','setInputFiles('+JSON.stringify(resolve(folder))+')');
  edit("const blobs = [...document.querySelector('input').files];",
    "const {admitted}=await import('./ordered-source.mjs');const context={...model,url:model.shards[0].url,size:model.shards.reduce((sum,s)=>sum+s.bytes,0)};"+
    "const grant=await admitted(context,document.querySelector('input').files,"+JSON.stringify(pin)+");"+
    "if(grant.bytes!==0)throw Error('Unexpected placement');const blobs=await grant.source.open();");
  edit('const plan = await planPages(snapshot, gguf);',"const {checkpointStages}=await import('./checkpoint-stages.mjs');const stages=checkpointStages(gguf,planPages,prepareWeights)(snapshot);const plan=await stages.pages();");
  edit('const weights = await prepareWeights(snapshot, gguf);','const weights=await stages.weights();');
`+s.slice(b);
  edit("edit('const plan = await planPages(snapshot, gguf);','const checked=performance.now();const plan=await planPages(snapshot,gguf);');",
    "edit('const {checkpointStages}=', 'const checked=performance.now();const {checkpointStages}=');");
  edit("const settle=candidate?'reader.settleFixed()':'0';","const settle='0';");
  edit("const {output}=read('layout');","const {output}=JSON.parse(readFileSync('prism/cover/layout.json'));");
  edit('const ready=performance.now();','const ready=performance.now();if(w.getNumThreads()!==activation.workers)throw Error("Effective team differs");');
  edit('const times={mountMs:',"const times={routing:plan.routingWidth,available:activation.available,provider:activation.providerKappa,mountMs:");
  const metrics=[...Object.values(fields),'localBytes','localUniqueBytes','localAddressHits',
    'transportProducts','concurrentProofJobs','demandProofJobs','transportReservedBytes',
    'openedBytes','peerViewBytes','operandAcquires','sharedProofJobs'];
  edit('["routeMacs",',JSON.stringify([...new Set(metrics),'routeMacs']).slice(0,-1)+',');
  edit('sourceBytes:receipt.costs.sourceBytes','sourceBytes:receipt.costs.sourceBytes,routeMacs:receipt.costs.routeMacs,columns:receipt.costs.transportColumns');
  return {...r,source:s};
}});
await import(url).finally(()=>hook.deregister());
