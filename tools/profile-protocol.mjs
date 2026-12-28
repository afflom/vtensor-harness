// Replay an already measured worker SSE stream through each adapter in
// isolation. No inference, network traffic, export or answer-cache lookup.
import {readFileSync} from 'node:fs';
import {createTelemetry} from '../src/telemetry.mjs';
import {lower} from '../src/native/contracts.mjs';
import {output} from '../src/native/output.mjs';
import {sequenceGrants} from '../src/prism/grant.mjs';
import {product} from '../src/prism/qwen.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {target} from '../src/native/api.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const [file,spec]=process.argv.slice(2);
const stream=readFileSync(file);
const request=JSON.parse(readFileSync(spec));
const lines=stream.toString().split('\n').filter(x=>x.startsWith('data: ')).map(s=>s.slice(6));
if(lines.pop()!=='[DONE]')throw Error('Missing worker confirmation');
const sdk=createTelemetry({serviceName:product.id});
const reserve=sequenceGrants(product.root,undefined,graph.facets.desiredState.execution.nativeGraph);
function sample(){
  let begin=performance.now(),bytes=0;
  function duration(){
    const end=performance.now(),elapsed=end-begin;
    begin=end;
    return elapsed;
  }
  const {body,contract}=lower(request);
  const prepareMs=duration();
  const frames=lines.map(s=>JSON.parse(s));
  const parseMs=duration();
  const response=output(request,contract,body,e=>{bytes+=Buffer.byteLength(JSON.stringify(e));});
  response.start();
  for(const frame of frames)response.chunk(frame);
  response.confirm();
  response.finish();
  const conversionMs=duration();
  const grant=reserve(body,product.context);
  for(const frame of frames)grant.chunk(frame);
  grant.confirm();
  const receipt=grant.finish('ok');
  const grantMs=duration();
  const op=sdk.begin('gen_ai.responses');
  op.grant({units:receipt.units});
  for(const frame of frames)op.chunk(frame);
  op.settlement(receipt,0);
  op.end();
  return {prepareMs,parseMs,conversionMs,grantMs,instrumentationMs:duration(),bytes};
}
try{
  const cold=sample(),warm=sample();
  console.log(JSON.stringify({modelKappa,profile:target.protocols.responses,trace:kappa(stream),wireBytes:stream.length,
    frames:lines.length,cold,warm},null,2));
}finally{await sdk.shutdown();}
