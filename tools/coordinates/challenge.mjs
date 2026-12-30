// Test the actual upstream inputs without touching the checkout.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from '../../native/coordinates/authority.mjs';
import required from '../../native/coordinates/bindings.json' with {type:'json'};

const tree=process.argv[2];
for(const {domain,operation,library} of required){
  const original=resolve(tree,domain,operation,library);
  for(const suffix of ['/src/lib.rs','/evidence/compiler-input.json','/evidence/attestation.json']){
    let changed=false;
    assert.throws(()=>resolve(tree,domain,operation,library,path=>{
      const bytes=readFileSync(path);
      if(path.endsWith(suffix)){
        changed=true;
        bytes[bytes.length-1]^=1;
      }
      return bytes;
    }),{code:'ERR_ASSERTION'});
    assert(changed);
  }
  assert.throws(()=>resolve(tree,domain,operation,library+'-foreign'),{code:'ERR_ASSERTION'});
  assert.deepEqual(resolve(tree,domain,operation,library),original);
  console.log(operation,'verified');
}
