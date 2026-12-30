// An archived decoder can depend on an earlier platform implementation.
// Resolve both identities against the exact bytes originally admitted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {runtimeCompiler} from '../system/contract.mjs';
const {admit}=await runtimeCompiler(process.env.HARNESS);
const digest=record=>createHash('sha256').update(record).digest('hex');
const roots=['system',...fs.readdirSync('checks').map(name=>'checks/'+name)
  .filter(dir=>fs.existsSync(dir+'/decoder.json'))];
const platforms=new Map();
for(const root of roots) {
  if(!fs.existsSync(root+'/board.json'))continue;
  const bytes=fs.readFileSync(root+'/board.json');
  const graph=admit(JSON.parse(bytes));
  assert.equal(graph.execution.capability,'platform');
  platforms.set(digest(bytes),graph);
}
const used=new Set();
for(const root of roots) {
  const pins=JSON.parse(fs.readFileSync((root==='system'?'checks':root)+'/provider.json'));
  const bytes=fs.readFileSync(root+'/decoder.json');
  assert.equal(digest(bytes),pins.decoderRecord,'changed decoder receipt');
  const decoder=admit(JSON.parse(bytes));
  assert.equal(decoder.modelKappa,pins.decoder);
  const platform=platforms.get(pins.platformRecord);
  assert.ok(platform,'missing board admission');
  used.add(pins.platformRecord);
  assert.equal(platform.modelKappa,pins.platform);
  assert.equal(decoder.execution.runtime.platform,pins.platform,'decoder bound to another platform');
  assert.equal(decoder.execution.provider,platform.execution.provider);
  for(const field of ['states','events','initial','cells'])
    assert.deepEqual(decoder[field],platform[field],'different lifecycle');
}
assert.equal(used.size,platforms.size,'orphan board admission');
console.log('Verified',roots.length,'decoder admissions against',used.size,'platform receipts');
