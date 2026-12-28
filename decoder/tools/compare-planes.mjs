// Assert numerical identity before accepting a new pair of executables.
// Distinguish changes to guest traffic from changes to the numerical graph.
import assert from 'node:assert/strict';
export function comparePlanes(record,control){
  const actual=structuredClone(record),expected=structuredClone(control);
  function traffic(a,b){
    const {stats:x}=a,{stats:y}=b;
    if(!Object.hasOwn(x,'phase'))return;
    assert.ok(Number.isSafeInteger(x.phase)&&x.phase>=0);
    assert.equal(x.spectrum,0);
    if(y.spectrum){
      assert.ok(x.phase>0&&x.phase<=y.spectrum);
      assert.ok(x.readBytes<y.readBytes&&x.writtenBytes<y.writtenBytes);
    }else assert.equal(x.phase,0);
    delete x.phase;
    for(const key of ['spectrum','readBytes','writtenBytes']){
      if(!y.spectrum&&key!=='spectrum')assert.equal(x[key],y[key]);
      if(key!=='spectrum'){delete x[key];delete y[key];}
    }
    delete x.spectrum;
    delete y.spectrum;
  }
  if(actual.qwen){
    for(const name of ['qwen','muse'])traffic(actual[name],expected[name]);
    delete actual.guest;delete expected.guest;
  }else{
    traffic(actual,expected);
    delete actual.wasm;delete expected.wasm;
  }
  delete actual.activation;delete expected.activation;
  assert.deepEqual(actual,expected);
}
