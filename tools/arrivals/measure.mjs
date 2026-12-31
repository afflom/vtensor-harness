// Only the qualification process reads routed operands. Neither the active
// API nor the release binary has a switch for this diagnostic.
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {schedule} from '../demand/stage.mjs';
const team=pathToFileURL(resolve('tools/check-teams.mjs')).href;
const launcher=pathToFileURL(resolve('src/host/llama-server.mjs')).href;
const [fixture]=process.argv.splice(2,1);
assert(['released','adjacent'].includes(fixture));
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==team&&url!==launcher)return result;
  let source=Buffer.from(result.source).toString();
  function lower(key,replacement){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>replacement);
  }
  if(url===team){
    source=schedule(source);
    lower('return Object.assign(row,{input:address(body),',
      'return Object.assign(row,{scores:scores.map(item=>[item.id,item.top_logprobs.map(p=>[p.id,p.logprob])]),input:address(body),');
    if(fixture==='adjacent')lower('const fixtures=[{prompt:coding.prompt,n_predict:5},{prompt:[0],n_predict:2}];',`
    const native=JSON.parse(readFileSync('prism/verification.json')).coding.native;
    const fixtures=[coding.prompt,[...coding.prompt,native[0][0]]].map(prompt=>({prompt,n_predict:native.length}));`);
    lower('const sources=new Map();','const sources=new Map(),windows=new Map();');
    lower('const trace={...sdk,',`const trace={...sdk,arrival(sample,activation){
      if(!windows.has(activation))windows.set(activation,[]);
      windows.get(activation).push(sample);
    },`);
    lower('row.projections=sources.get(backend.activation)??[];',`
      row.windows=windows.get(backend.activation);
      windows.delete(backend.activation);
      row.projections=sources.get(backend.activation)??[];`);
    lower('const trial={order,...verified,','const trial={fixture:'+JSON.stringify(fixture)+',order,...verified,');
    lower('JSON.stringify(trial,null,2)','JSON.stringify(trial)');
  }else{
    lower("  control.on('line', line => {",`  control.on('line', line => {
    const mark='PRISM_ARRIVALS ';
    if(line.startsWith(mark)){
      sdk.arrival(JSON.parse(line.slice(mark.length)),config.activation);
      return;
    }`);
  }
  return {...result,source};
}});
await import(team);
