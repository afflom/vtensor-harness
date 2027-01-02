// Keep the physical shell used by a measurement distinct from its successor.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {current} from '../continuous/check-site.mjs';
import archive from '../../prism/package-source/predecessor.json' with {type:'json'};
import measured from '../../prism/linear-use/site.json' with {type:'json'};
export function source(path){
  if(!Object.hasOwn(archive,path))return identity(readFileSync(path,'utf8'));
  const {blob,address}=archive[path];
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  const original=execFileSync('git',['cat-file','blob',blob],{encoding:'utf8'});
  assert.equal(identity(original),address);
  return address;
}
export function measurementSite(){
  const live=current();
  assert.deepEqual(live,JSON.parse(readFileSync('prism/package-source/site.json')));
  const numerical=site=>Object.entries(site).filter(([p])=>p.endsWith('.wasm')).map(([,hash])=>hash);
  assert.equal(numerical(live).length,1);
  assert.deepEqual(numerical(live),numerical(measured));
  return measured;
}
