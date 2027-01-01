import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as parent} from '../extent-team/site.mjs';
import {coordinate,directory} from './directory.mjs';
import {verify} from './proof.mjs';
import queries from '../../prism/loader/coordinates.json' with {type:'json'};
import catalog from '../../prism/loader/catalog.json' with {type:'json'};
import reference from '../../prism/extent-team/lifecycle.json' with {type:'json'};

// Only a fixed send to the independently verifying worker can consume a
// predicted address. It confers no read authority on any other consumer.
// An unresolved coordinate still requires identification by the store.
export function bind(reader,record){
  verify(queries,record);
  const {prefix,width,encoded,seal,bytes}=record;
  const edit=(before,after)=>{
    assert.equal(reader.split(before).length,2,before);
    reader=reader.replace(before,()=>after);
  };
  const declaration='  const store = new KappaStore();';
  edit(declaration,declaration+`
  const fixed=weights===product.root&&pages?.catalog?
    (${directory})(${JSON.stringify({prefix,width,encoded,seal,bytes})},payloadKappa):undefined;
  const locate=(name,size,start,length)=>(${coordinate})(address,modelKappa,weights,name,size,start,length);`);
  const budget=reader.match(/verificationBytes: [^,\n]*proofWidth/);
  assert(budget);
  edit(budget[0],budget[0].replace('verificationBytes: ','verificationBytes: '+bytes+' + '));
  edit('async function transfer(blob, offset, size2, role) {','async function transfer(blob, offset, size2, role, name) {');
  edit('return transfer(blob, offset, size2, role);','return transfer(blob, offset, size2, role, name);');
  edit('const { buffer, payload } = await enqueue(blob, offset, size2, role);',
    'const { buffer, payload } = await enqueue(blob, offset, size2, role, name);');
  // No authority is retained for a predicted payload. A null location
  // records unique volume only. resolve() continues to reject it, and
  // only #bind after independently hashing bytes can publish a location.
  edit('  async identify(blob, start, length) {',`  async issue(blob,start,length,key){
    const bytes=await this.#read(blob,start,length);
    if(!this.#placements.has(key)){
      this.#placements.set(key,null);
      this.#uniqueBytes+=length;
    }
    return {key,bytes,known:true};
  }
  async identify(blob, start, length) {`);
  edit('this.#placements.set(key, { blob, start, length });\n      this.#uniqueBytes += length;',
    'this.#placements.set(key, { blob, start, length });\n      this.#uniqueBytes += length;\n    } else if(this.#placements.get(key)===null){\n      this.#placements.set(key,{blob,start,length});');
  edit('const {key,bytes,known}=await store.identify(blob,offset,length);',
    `const expected=fixed&&typeof name==="string"&&blob instanceof Blob?
       fixed(locate(name,blob.size,offset,length)):undefined;
  const {key,bytes,known}=await (expected===undefined?
      store.identify(blob,offset,length):store.issue(blob,offset,length,expected));`);
  return reader;
}
export async function lower(){
  const {compiled,...prior}=await parent();
  assert.deepEqual(prior,reference.binding);
  const file='weight-reader';
  compiled[file]=bind(compiled[file],catalog);
  return {compiled,...prior,modules:{...prior.modules,[file]:identity(compiled[file])},fixedDirectory:catalog.key};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const {compiled,...binding}=await lower();
  const path=join(root,'pins.json'),old=JSON.parse(readFileSync(path));
  assert.deepEqual(old,{proof:reference.worker,binding:reference.binding});
  for(const tree of ['overlay','.build/ui/apps/chat']){
    const file=join(root,'examples/main',tree,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(file,'utf8')),old.binding.modules['weight-reader']);
    writeFileSync(file+'.next',compiled['weight-reader'],{flag:'wx'});
    renameSync(file+'.next',file);
  }
  writeFileSync(path,JSON.stringify({...old,binding}));
}
