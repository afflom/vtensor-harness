import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {hash} from '../pins/lower.mjs';
import {bind} from '../ready/lower.mjs';
import {compile} from '../arrival/site.mjs';
import reference from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import * as pass from './lower.mjs';

export async function generate(){
  const {compiled,binding,next}=await compile(pass);
  for(const [name,transform] of [['startup',pass.startup],['weight-reader',pass.reader]]){
    assert.equal(identity(compiled[name]),reference.binding.modules[name]);
    compiled[name]=transform(compiled[name]);
    binding.modules[name]=identity(compiled[name]);
  }
  const volume=pass.volume();
  const shards=pass.shards(readFileSync('pages/shards.mjs','utf8'));
  binding.modules.volume=identity(volume);
  binding.modules.shards=identity(shards);
  return {compiled,binding,volume,shards,next};
}
export async function lower(){
  const {compiled,binding}=await generate();
  return {compiled,...binding};
}
export async function specialize(root){
  const read=file=>readFileSync(join(root,file),'utf8');
  const {compiled,binding,volume,shards,next}=await generate();
  const {proof,output}=bind(read('esm/index.js'),await pass.prior(),next,reference);
  const runtime=pass.split(output);
  proof.moduleSha256=hash(runtime);
  const dest='examples/main/overlay/src/lib/wllama/';
  for(const name of Object.keys(compiled))
    assert.equal(identity(read(dest+name+'.mjs')),reference.binding.modules[name]);
  assert.equal(read(dest+'shards.mjs'),readFileSync('pages/shards.mjs','utf8'));
  assert.deepEqual(JSON.parse(read('pins.json')),{proof:reference.worker,binding:reference.binding});
  const write=(file,text)=>writeFileSync(join(root,file),text);
  for(const [name,source] of Object.entries({...compiled,shards}))write(dest+name+'.mjs',source);
  write('volume.mjs',volume);
  write('esm/index.js',runtime);
  write('pins.json',JSON.stringify({proof,binding}));
  console.log(proof);
}
if(import.meta.main)await specialize(process.argv[2]);
