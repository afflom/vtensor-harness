import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {link} from '../../prism/obligations/volume.mjs';
import model from '../../prism/qwen.json' with {type:'json'};
const hash=data=>createHash('sha256').update(data).digest('hex');
const dir=process.argv[2];
const read=name=>readFileSync(join(dir,name));
const layout=read('layout.json'),headers=read('headers.bin'),volume=JSON.parse(read('volume.json'));
assert.equal(hash(layout),volume.layout);
const plan=link(model,volume,JSON.parse(layout));
assert.equal(headers.length,plan.headerBytes);
const data=JSON.stringify({...plan,headers:hash(headers)});
writeFileSync(join(dir,'catalog.json'),data);
console.log(JSON.stringify({root:model.root,relation:plan.relation,catalog:hash(data),
  catalogBytes:Buffer.byteLength(data),headerBytes:headers.length,
  runs:plan.shards.map(s=>s.runs.length),volume}));
