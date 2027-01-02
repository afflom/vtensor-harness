// Expose existing symbols on private copies of the linked browser binary.
// All state, query and output bytes stay in the original memory domain.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {expose} from '../rank-layout/image.mjs';
import trunk from '../../prism/trunk.json' with {type:'json'};
import {layout} from './lower.mjs';

const hash=data=>createHash('sha256').update(data).digest('hex');
export function widths(){
  const bounds=[layout.cells,layout.terms,trunk.parameters.d];
  return [...new Set(bounds.flatMap(n=>[n-1,n,n+1]))];
}
export function instance(folder){
  const file=join(folder,'esm/wasm/wllama.wasm');
  const raw=readFileSync(file);
  const records=execFileSync('bash',['-c',`set -eo pipefail
    wasm-tools print "$1" | LC_ALL=C awk '
    /^  \\(func /{active=$2=="$prism_delta"; if(active || $2=="$prism_delta_words")print $2,$3}
    active && $1=="v128.any_true"{n++}
    END{print "tests",n+0}'`,'inspect',file],{encoding:'utf8'});
  const rows=records.trim().split('\n').map(line=>line.split(' '));
  assert.equal(rows.length,3);
  const entries=Object.fromEntries(rows.map(([k,v])=>[k,Number(v.replace(/[();]/g,''))]));
  const probes={};
  function bind(name){
    const index=entries['$'+name];
    assert(Number.isSafeInteger(index)&&index>=0);
    const code=expose(raw,index),module=new WebAssembly.Module(code);
    probes[name]=hash(code);
    const imports={};
    for(const {module:host,name:port,kind,type} of WebAssembly.Module.imports(module)){
      assert(['memory','function'].includes(kind));
      (imports[host]??={})[port]=kind==='memory'?new WebAssembly.Memory(type):()=>{throw Error(port);};
    }
    const {prism_rank_row:call}=new WebAssembly.Instance(module,imports).exports;
    return {call,memory:imports.env.memory};
  }
  const {call:words}=bind('prism_delta_words');
  const {call,memory}=bind('prism_delta');
  assert.equal(call.length,10);
  const root=memory.buffer.byteLength,step=Float32Array.BYTES_PER_ELEMENT;
  const page=root/memory.grow(0);
  function execute(n,gates,project,damage){
    const scratch=words(n);
    let cursor=root;
    const take=length=>{const ptr=cursor;cursor+=length*step;return ptr;};
    const state=take(n*n),tmp=take(scratch),k=take(n),v=take(n),g=take(gates),q=take(n),out=take(n);
    const missing=cursor-memory.buffer.byteLength;
    if(missing>0)memory.grow(Math.ceil(missing/page));
    const view=(p,len)=>new Float32Array(memory.buffer,p,len);
    view(root,(cursor-root)/step).fill(0);
    for(const [ptr,len] of [[state,n*n],[k,n],[v,n],[q,n],[g,gates]]){
      const a=view(ptr,len);
      for(let i=0;i<len;i++)a[i]=Math.sin(i)/n;
    }
    const invoke=()=>call(n,state,tmp,k,v,g,gates,0.5,project?q:0,project?out:0);
    if(damage){
      view(state,n*n)[n*n-1]=Infinity;
      assert.throws(invoke,WebAssembly.RuntimeError);
    }else invoke();
    const digest=p=>hash(new Uint8Array(memory.buffer,p,p===state?n*n*step:n*step));
    return {state:digest(state),scores:digest(out),scratch};
  }
  return {record:{module:hash(raw),bytes:raw.length,probes,tests:entries.tests},execute};
}
export function trial(a,b){
  const pair=[a,b].map(instance);
  const rows=[];
  for(const n of widths())for(const gates of new Set([1,n]))
    for(const projection of [false,true])for(const damage of [false,true]){
      const [control,candidate]=pair.map(p=>p.execute(n,gates,projection,damage));
      assert.deepEqual(candidate,control);
      rows.push({n,gates,projection,damage,...control});
    }
  return {modules:pair.map(p=>p.record),rows};
}
if(import.meta.main)console.log(JSON.stringify(trial(...process.argv.slice(2)),null,2));
