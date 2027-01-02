// Settlement separates numerical coverage from certification of the
// particular browser application and the observed offline conversation.
import assert from 'node:assert/strict';
import {join,basename} from 'node:path';
import {placement} from './encode.mjs';
import {read,graph,sources} from '../headers/verify.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {inspect} from '../package-source/verify.mjs';
import {replay} from '../volume/verify.mjs';
import model from '../../prism/qwen.json' with {type:'json'};
import grant from '../../prism/cover/grant.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import app from '../../prism/shell/compiled.json' with {type:'json'};

export async function verifyBundle(dir,action){
  const project=read(dir,'project'),bundle=read(dir,'bundle'),chat=read(dir,'local');
  const layout=JSON.parse(placement());
  assert.deepEqual(layout.sources,grant.certificate.sources.map(s=>s.sha256));
  assert.deepEqual(project,{root:pin.root,layout:pin.volume.layout,catalog:pin.catalog,
    operandBytes:pin.volume.bytes,metadataBytes:pin.catalogBytes+pin.headerBytes,
    logicalBytes:grant.logicalBytes,sourceDigests:layout.sources});
  assert.deepEqual(bundle,{application:app.address,...grant});
  const restored=read(dir,'restored');
  assert.deepEqual(restored,model.shards.map(({url,bytes,sha256})=>({name:basename(new URL(url).pathname),bytes,sha256})));
  inspect(chat);
  assert.equal(chat.appCacheEntries,app.files);
  assert.deepEqual(chat.certificate,bundle.certificate);
  const code=sources(['prism/obligations/volume.mjs','src/prism/volume.mjs','src/prism/package-source.mjs',
    'tools/package-source/chat.mjs','tools/headers/verify.mjs','test/browser-encode.test.mjs',
    ...['encode.mjs','recover.mjs','layout.py','compare.mjs','check.mjs','pack.mjs','start.py','offline.mjs','replay.mjs','OFFLINE.md']
      .map(name=>'tools/image/'+name)]);
  const plan=graph([
    ['placement',[],{code,parent:replay('prism/volume'),pin,regions:layout.regions.length}],
    ['projection',['placement'],project],
    ['recovery',['projection'],{bundle,restored}],
    ['application',[],app],
    ['offline',['recovery','application'],chat]
  ]);
  if(action==='issue')writeRecord(join(dir,'offline.json'),await issue(plan));
  return check(plan,read(dir,'offline'));
}
if(import.meta.main)console.log(await verifyBundle(...process.argv.slice(2)));
