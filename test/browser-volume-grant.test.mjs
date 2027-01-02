import assert from 'node:assert/strict';
import test from 'node:test';
import {compile,snapshot} from '../tools/volume-grant/site.mjs';
import {coordinate} from '../prism/obligations/pitch.mjs';
import {leafDomain} from '../src/prism/physical-view.mjs';
import {identity} from '../src/prism/intent.mjs';
import {File} from 'node:buffer';

const {binding,compiled}=await compile();
const {views}=await import('data:text/javascript;base64,'+Buffer.from(compiled.volume).toString('base64'));
const source=snapshot(views);
const {leaf,accepts}=leafDomain(Function('return '+coordinate())());

test('both physical layouts supply the same ordered leaves without granting their gaps',async()=>{
  for(const [name,text] of Object.entries(compiled))assert.equal(binding.modules[name],identity(text));
  const bytes=new Blob(['aaBBccDDeeFF']);
  const header=new Blob(['!']);
  const logical=views.source(bytes,[[0,2],[4,6],[8,10]],header,0,1);
  const merged=views.join([new Uint8Array([33]),source(new Blob(['aaccee']))]);
  for(const view of [source(logical),merged]){
    assert.equal(source(view),view);
    assert.equal(await views.read(view,0,7).text(),'!aaccee');
    const grant=structuredClone(views.grant(view,1,7,2));
    assert(accepts(grant,2));
    assert.equal(grant.pitch,view===logical?4:2);
    for(const i of [2,0,1])assert.equal(await leaf(grant,2*i,2).text(),['aa','cc','ee'][i]);
    for(const i of [-1,1,6])assert.throws(()=>leaf(grant,i,2));
    assert(!accepts({...grant,pitch:grant.pitch+1},2));
  }
  assert.throws(()=>views.grant(views.source(bytes,[[0,2],[4,6],[9,11]]),0,6,2));
  assert.throws(()=>views.grant(views.join([source(bytes),source(new Blob(['aa']))]),0,14,2));
});

test('cache admission keeps stable Blob scopes and isolates each file snapshot',()=>{
  const immutable=new Blob(['x']);
  assert.equal(source(immutable),source(immutable));
  assert.notEqual(source(immutable),source(new Blob(['x'])));
  const file=new File(['x'],'x');
  assert.notEqual(source(file),source(file));
  assert.throws(()=>source({size:1}));
  assert.throws(()=>source(snapshotProxy()));
  function snapshotProxy(){return Object.create(Object.getPrototypeOf(source(immutable)));}
});
