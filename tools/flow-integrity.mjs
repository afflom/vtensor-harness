// Local transport integrity only. A self-consistent address cannot establish
// issuer authority or replace a fresh Console verification of a changed graph.
import {readFileSync,readdirSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {canonicalJson} from '../node_modules/prism-code/src/archive.mjs';

export function flowAddress({checkpointKappa,emissionReceipt,...body}){
  const address=kappa(Buffer.from(canonicalJson(body)));
  if(body.type!=='uor.flow-run.v1'||address!==checkpointKappa||
     emissionReceipt?.sourceModelKappa!==address||emissionReceipt.outputBlake3!==address||
     emissionReceipt.admissionKernelVersion!==body.admissionKernelVersion||
     emissionReceipt.specVersion!==body.specVersion)
    throw Error('Inconsistent flow checkpoint or receipt');
  return address;
}
export function inspectFlows(){
  const folder=new URL('../prism/',import.meta.url);
  return readdirSync(folder).filter(name=>name.endsWith('-flow.json')).sort().map(name=>{
    const {checkpoint}=JSON.parse(readFileSync(new URL(name,folder)));
    return {name,steps:checkpoint.steps.length,address:flowAddress(checkpoint)};
  });
}
if(import.meta.main)console.log(JSON.stringify(inspectFlows(),null,2));
