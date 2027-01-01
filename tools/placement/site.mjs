import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {lower as prior} from '../components/site.mjs';
import baseline from '../../prism/components/browser.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

// Fixed operands have one disclosed destination, the model loader. Its
// transport frame is already an admissible physical extent. Keep the
// immutable address in KappaStore and give the loader exclusive ownership.
async function deliver(store,blob,offset,length){
  const {key,bytes,known}=await store.identify(blob,offset,length);
  const view=bytes??await store.resolve(key);
  if(view.byteOffset||view.byteLength!==length||view.buffer.byteLength!==length||
      !(view.buffer instanceof ArrayBuffer))throw Error('Invalid fixed operand ownership');
  return {buffer:view.buffer,payload:key,known};
}
export function bind(reader){
  const key='    const target = new Uint8Array(end - offset);';
  assert.equal(reader.split(key).length,2);
  // The admitted upper bound, transfer budget and serialized reader are
  // upstream of this point. Paged consumers keep the indexed ring contract.
  return reader.replace(key,()=>`    if (!role) {
      const length=end-offset;
      transportPeakBytes=Math.max(transportPeakBytes,length);
      const start=performance.now();
      const frame=await (${deliver.toString()})(store,blob,offset,length);
      const elapsed=Math.round((performance.now()-start)*1000);
      movement.identifyMicros+=elapsed;
      movement.waitMicros+=elapsed;
      if(frame.known)movement.addressHits++;
      movement.forwardedBytes+=length;
      delivered+=length;
      return frame;
    }
${key}`);
}
export async function lower(){
  const {compiled,...binding}=await prior();
  assert.deepEqual(binding,baseline.binding);
  const reader=compiled['weight-reader']=bind(compiled['weight-reader']);
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},placement:identity(deliver.toString())};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const {compiled,...binding}=await lower();
  for(const path of ['overlay','.build/ui/apps/chat']){
    const file=join(root,'examples/main',path,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(file,'utf8')),baseline.binding.modules['weight-reader']);
    writeFileSync(file,compiled['weight-reader']);
  }
  writeFileSync(join(root,'placement.json'),JSON.stringify(binding));
}
