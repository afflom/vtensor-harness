// The complete input including guards, state staging and error effects is
// authenticated before any rewrite. A new input needs independent admission.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import parent from '../../prism/stream/numerical.json' with {type:'json'};
import snapshot from '../../bare-metal/context/checks/integer/decoder.json' with {type:'json'};
import {prove} from '../stream/lower.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function admit(proof,ops,radix){
  const hosts=[parent.linux,parent.browser].filter(p=>p.output===sha(ops));
  assert.equal(hosts.length,1,'unqualified producer');
  assert.deepEqual(hosts[0],proof);
  assert.equal(sha(radix),proof.reducer,'unqualified reduction');
  assert.deepEqual(proof.contract,prove(undefined,snapshot.admission));
  return proof.contract;
}
if(import.meta.main){
  const [src,path,prior]=process.argv.slice(2);
  const proof=JSON.parse(readFileSync(prior));
  const read=file=>readFileSync(join(src,file));
  const contract=admit(proof,read('ops.rs'),read('radix.rs'));
  const tmp=mkdtempSync(join(tmpdir(),'prism-lanes-'));
  try{
    const sites=Number(execFileSync('cargo',['run','--locked','--quiet','--manifest-path',resolve(import.meta.dirname,'Cargo.toml'),
      '--target-dir',tmp,'--',resolve(src)],{encoding:'utf8',stdio:['ignore','pipe','inherit']}));
    assert(Number.isSafeInteger(sites)&&sites>0);
    const record={contract,sites,input:proof.output,inputReducer:proof.reducer,
      output:sha(read('ops.rs')),reducer:sha(read('radix.rs'))};
    writeFileSync(path,JSON.stringify(record,null,2)+'\n');
  }finally{rmSync(tmp,{recursive:true,force:true});}
}
