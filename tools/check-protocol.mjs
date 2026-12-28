// Run the upstream Open Responses validators without altering their requests.
// Run from Bun with the upstream checkout and its Zod dependency installed.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const [checkout,origin,timeout, ...only]=process.argv.slice(2);
if(!checkout||!origin)throw Error('Expected checkout, origin, optional client deadline in ms and optional case IDs');
const graph=JSON.parse(readFileSync(new URL('../prism/harness-model.json',import.meta.url)));
const {host,routes}=graph.facets.api.native;
const url=new URL(origin);
if(url.hostname!==host||url.protocol!=='http:')throw Error('Expected Prism loopback origin');
const revision=execFileSync('git',['-C',checkout,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const health=await (await fetch(new URL(routes.health,url))).json();
const {runAllTests,testTemplates}=await import(pathToFileURL(resolve(checkout,'src/lib/compliance-tests.ts')).href);
const config={baseUrl:new URL(routes.responses,url).href.slice(0,-'/responses'.length),
  apiKey:'local',authHeaderName:'Authorization',useBearerPrefix:true,model:health.model,runtime:'server'};
if(timeout){
  config.timeoutMs=Number(timeout);
  if(!Number.isSafeInteger(config.timeoutMs)||config.timeoutMs<=0)throw Error('Invalid test deadline');
}
const tests=testTemplates.filter(t=>!only.length||only.includes(t.id));
if(!tests.length||only.some(id=>!tests.find(t=>t.id===id)))throw Error('Unknown case');
// Keep deadline measurements separate from the burst experiment. The
// upstream driver runs all provided cases concurrently within each group.
const results=[];
const groups=process.env.PROTOCOL_BURST? [tests]:tests.map(test=>[test]);
for(const group of groups)results.push(...await runAllTests(config,t=>{
  if(t.status!=='running')console.error(t.id,t.status,t.duration);
},group));
const cases=results.map(({id,status,duration,errors,streamEvents})=>({id,status,duration,errors,streamEvents}));
console.log(JSON.stringify({revision,modelKappa:health.modelKappa,weights:health.weights,
  timeoutMs:config.timeoutMs??null,groups:groups.length,cases},null,2));
if(cases.some(c=>c.status!=='passed'))process.exitCode=1;
