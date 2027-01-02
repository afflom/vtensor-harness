// The full-size receipt establishes source integrity and physical coverage.
// Independent destination writes and recovery are exercised by the fixture.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import source from '../../prism/image-grant/delivery.json' with {type:'json'};
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {transferPlan} from './transfer.mjs';
const {graph,read,sources}=await import('../headers/verify.mjs');
const {inspect}=await import('../package-source/verify.mjs');

export function measure(folder){
  const {start,end,size,catalog,headers}=transferPlan(folder);
  return {start,end,size,operandBytes:end-start,unownedBytes:size-(end-start),
    catalogBytes:catalog.length,headerBytes:headers.length};
}

export async function verify(dir,publish=false){
  const run=read(dir,'local');
  inspect(run);
  assert.deepEqual(run.certificate,source.certificate);
  const measured=read(dir,'extent');
  const {start,bytes,size}=pin.volume;
  assert.deepEqual(measured,{start,end:start+bytes,size,operandBytes:bytes,unownedBytes:size-bytes,
    catalogBytes:pin.catalogBytes,headerBytes:pin.headerBytes});
  assert.equal(source.logicalBytes,bytes+pin.headerBytes);
  assert.equal(source.fileBytes,size+pin.headerBytes+pin.catalogBytes);
  const program=sources(['prism/obligations/volume.mjs','tools/image/encode.mjs','tools/image/check.mjs',
    'tools/image/pack.mjs','tools/image/check-bundle.mjs','tools/image/transfer.mjs',
    'tools/image/transfer-evidence.mjs','tools/image/offline.mjs','tools/package-source/chat.mjs',
    'test/browser-transfer-image.test.mjs']);
  const plan=graph([
    ['projection',[],{pin,program}],
    ['source',['projection'],source],
    ['extent',['source'],measured],
    ['offline',['source'],run],
    ['coverage',['extent','offline'],{key:source.key,root:source.root}]
  ]);
  if(publish){
    const path=join(dir,'transfer.json');
    assert(!existsSync(path));
    writeRecord(path,await issue(plan));
  }
  return check(plan,read(dir,'transfer'));
}
if(import.meta.main){
  const [dir,bundle]=process.argv.slice(2);
  if(bundle){
    const {checkBundle}=await import('./check-bundle.mjs');
    assert.deepEqual(checkBundle(bundle),source);
    writeRecord(join(dir,'extent.json'),measure(join(bundle,'model')));
  }
  console.log(await verify(dir,!!bundle));
}
