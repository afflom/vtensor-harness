// Collect successful receipts on the pinned volume. No changes to the
// arithmetic image or issued reads. The recording run never prices a plan.
import {registerHooks} from 'node:module';
import {join,resolve} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import prior from '../../prism/volume/stream.json' with {type:'json'};
const [build,out,folder]=process.argv.slice(2);
const entry=new URL('../ready/stream.mjs',import.meta.url).href;
const target=new URL('../probe-browser.mjs?stream',import.meta.url).href;
const file=resolve(out,'observed.json');
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==entry&&url!==target)return r;
  let text=Buffer.from(r.source).toString();
  if(url===target){
    text=replace(text,'requests.push([receipt.stride,receipt.operands]);\n            return confirm(receipt);',`
            const accepted=confirm(receipt);
            if(receipt.role==='expert'){
              const {stride,operands,materialized,capacity,residentBytes}=receipt;
              requests.push({stride,operands,acquired:materialized?.keys??[],checked:materialized?.verified??[],capacity,residentBytes});
            }
            return accepted;`);
  }else{
    text=replace(text,'vector,sample:()=>{}','vector,sample:()=>{},recordRoutes:true');
    text+='\nwriteRecord('+JSON.stringify(file)+',{requests:output.requests,costs:output.receipt.costs});';
  }
  return {...r,source:text};
}});
process.argv=[...process.argv.slice(0,2),build,out,join(folder,'prism.img'),join(folder,'site'),'stream'];
await import('../volume/probe.mjs').finally(()=>hook.deregister());
const row=JSON.parse(readFileSync(join(out,'stream.json')));
for(const k of ['worker','wasmSha256','request','usage','text'])assert.deepEqual(row[k],prior[k]);
const {requests,costs}=JSON.parse(readFileSync(file));
assert.equal(requests.reduce((n,r)=>n+r.acquired.length,0),costs.leafReads);
assert.equal(requests.reduce((n,r)=>n+r.acquired.length*r.stride,0),row.localBytes);
console.log({groups:requests.length,reads:costs.leafReads,bytes:row.localBytes});
