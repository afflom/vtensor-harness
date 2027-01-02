// Exercise the emitted synchronization with the release's actual routes.
// Public fixture ordinals affect the witness only, never production scheduling.
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {graphs} from '../graph-cost/account.mjs';
import {dictionary} from '../incidence/compile.mjs';
import {adapter,specialize} from './lower.mjs';
import trace from '../../prism/incidence/trace.json' with {type:'json'};
import stream from '../../prism/graph-cost/stream.json' with {type:'json'};
import measurements from '../../prism/graph-cost/dispatch.json' with {type:'json'};

export function schedule(){
  const {records}=dictionary();
  const groups=[];
  let last;
  for(const row of trace.rows){
    const keys=row.map(([i])=>records[i]);
    const {family,index}=keys[0];
    assert(keys.every(k=>k.family===family&&k.index===index));
    if(!last||last.index!==index||last.family!==family)groups.push(0);
    last=keys[0];
    groups[groups.length-1]++;
  }
  const costs=graphs(stream.events).flatMap(g=>g.rows.filter(r=>r.name==='MUL_MAT_ID'));
  const total=key=>costs.reduce((n,c)=>n+c[key],0);
  assert.equal(groups.length,total('calls'));
  assert.equal(trace.rows.length,total('gathers'));
  return {groups,projections:groups.length,publications:trace.rows.length,workers:stream.row.workers};
}

export function specimen(c,groups){
  const collective=c.slice(c.indexOf('void ggml_barrier(struct ggml_threadpool * tp) {'),c.indexOf('void ggml_threadpool_chunk_set('));
  const mask=c.match(/^#define GGML_THREADPOOL_N_THREADS_MASK .+$/m)[0];
  const {next}=specialize(adapter(c));
  const [call]=measurements.calls.filter(x=>next.includes(x));
  return `#include <stdatomic.h>
#include <stdbool.h>
${mask}
struct ggml_threadpool { atomic_int n_graph, n_barrier_passed, n_barrier; };
struct state { struct ggml_threadpool *threadpool; };
${collective}
static struct ggml_threadpool team;
static atomic_int completed, publications, started, failed;
static const unsigned groups[] = {${groups.join(',')}};
static void expect(int ok) { if (!ok) atomic_store(&failed,1); }
void initialize(int nth) { atomic_store(&team.n_graph,nth); }
int run(int ith,int nth) {
  struct state ctx={&team};
  struct state *params=&ctx;
  int generation=0;
  for(unsigned g=0;g<sizeof(groups)/sizeof(groups[0]);++g){
    bool prism_borrowed=false;
    int gathered=0;
    atomic_fetch_add(&started,1);
    for(unsigned i=0;i<groups[g];i++){
${next.replace(call,`expect(atomic_load(&completed)==generation*nth);
                        expect(atomic_fetch_add(&publications,1)==generation);`)}
      generation++;
      expect(atomic_load(&started)==(g+1)*nth);
      expect(atomic_load(&publications)==generation);
      atomic_fetch_add(&completed,1);
    }
    ggml_barrier(&team);
  }
  return atomic_load(&failed);
}`;
}

export async function exercise(code,n){
  const module=await WebAssembly.compile(code);
  // The test image links into a single Wasm page with no dynamic storage.
  const memory=new WebAssembly.Memory({initial:1,maximum:1,shared:true});
  const instance=await WebAssembly.instantiate(module,{env:{memory}});
  instance.exports.initialize(n);
  const lanes=Array.from({length:n},(_,i)=>new Worker(`
    const {parentPort,workerData:{i,n,module,memory}}=require('node:worker_threads');
    const {exports:api}=new WebAssembly.Instance(module,{env:{memory}});
    parentPort.postMessage(api.run(i,n));
  `,{eval:true,workerData:{i,n,module,memory}}));
  try{
    await Promise.all(lanes.map(l=>new Promise((ok,fail)=>{
      l.once('error',fail);
      l.once('message',value=>value?fail(Error('Early publication or consumption')):ok());
      l.once('exit',()=>fail(Error('Missing completion')));
    })));
  }finally{await Promise.all(lanes.map(l=>l.terminate()));}
}

export async function witness(source,clang){
  const {groups,...shape}=schedule();
  const input=specimen(source,groups);
  const page=new WebAssembly.Memory({initial:1}).buffer.byteLength;
  const dir=mkdtempSync(join(tmpdir(),'reader-witness-'));
  const file=join(dir,'sync.wasm');
  let code;
  try{
    writeFileSync(join(dir,'sync.c'),input,{flag:'wx'});
    execFileSync(clang,['--target=wasm32','-O3','-matomics','-mbulk-memory','-ffreestanding',
    '-nostdlib','-Wl,--no-entry,--export=run,--export=initialize,--import-memory,--shared-memory,--max-memory='+page+
    ',-z,stack-size=0','sync.c','-o',file],{cwd:dir});
    code=readFileSync(file);
  }finally{rmSync(dir,{recursive:true,force:true});}
  const teams=[...new Set([1,2,shape.workers])];
  for(const n of teams)await exercise(code,n);
  return {...shape,teams,schedule:identity(groups),source:identity(input),wasm:identity(Array.from(code))};
}
if(import.meta.main)console.log(JSON.stringify(await witness(readFileSync(process.argv[2],'utf8'),process.argv[3]),null,2));
