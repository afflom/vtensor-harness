import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {issue} from '../qualify-flows.mjs';
import authority from '../../prism/cut-price/equivalence.json' with {type:'json'};

// Only named operations, their declared edges and opaque content addresses
// can cross this boundary. Reconstruct the envelope before transmission.
const dependencies={
  source:[],provider:['source'],frontier:['provider'],capacity:['provider'],visits:['provider'],
  dispatch:['frontier','capacity','visits'],lifecycle:['dispatch'],fresh:['dispatch'],
  comparison:['fresh','lifecycle'],delivery:['comparison']
};
export function envelope(payloads){
  assert.deepEqual(Object.keys(payloads).sort(),Object.keys(dependencies).sort());
  const steps=Object.entries(dependencies).map(([id,requires])=>{
    const payloadKappa=payloads[id];
    assert.match(payloadKappa,/^blake3:[0-9a-f]{64}$/);
    return {id,requires:[...requires],payloadKappa};
  });
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export function validate(input){
  const graph=envelope(Object.fromEntries(input.steps.map(s=>[s.id,s.payloadKappa])));
  assert.deepEqual(input,graph);
  return graph;
}
if(import.meta.main){
  const graph=validate(JSON.parse(readFileSync(0,'utf8')));
  process.stdout.write(JSON.stringify(await issue(graph),null,2)+'\n');
}
