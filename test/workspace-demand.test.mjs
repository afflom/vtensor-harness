import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaces} from '../src/host/workspace.mjs';
import {capacity} from '../src/host/capacity.mjs';
import baseline from '../prism/workspace-trial/pair.json' with {type:'json'};

const empty=()=>({fixed:0,mapped:0,live:0,workspace:0,swap:0,backing:0});
function bind(pool,sample=empty){
  const slot=pool.open();
  slot.bind(sample);
  return slot;
}

test('a verified checkpoint can fill the page cache without exhausting the first causal graph',()=>{
  const {minimum}=baseline.initial;
  const file=baseline.host.bytes;
  const fs={'/proc/meminfo':'MemAvailable: '+file/1024+' kB','/proc/self/cgroup':'0::/scope',
    'memory.max':String(file),'memory.high':'max','memory.current':String(file),
    'memory.stat':'file '+file+'\nshmem 0\ninactive_file '+file+'\nfile_dirty 0\nfile_writeback 0'};
  const pool=workspaces(()=>capacity(path=>{
    if(path in fs)return fs[path];
    if(path.startsWith('/sys/fs/cgroup/scope/')){
      const name=path.split('/').at(-1);
      if(name in fs)return fs[name];
    }
    throw Object.assign(Error('absent'),{code:'ENOENT'});
  },baseline.host.threads));
  const worker=bind(pool);
  assert.equal(worker.request(minimum,minimum,1).granted,minimum);
  worker.commit(minimum,minimum,1);
  fs['memory.stat']=fs['memory.stat'].replace('file_dirty 0','file_dirty '+file);
  assert.throws(()=>worker.request(minimum,minimum,1),/Insufficient/);
});

test('pending, resident, swapped and unfulfilled commitments count once',()=>{
  const host={threads:5,bytes:1000};
  const pool=workspaces(()=>host);
  const memory=empty(),owner=bind(pool,()=>memory);
  const startup=()=>({fixed:100,minimum:200});
  const peer=pool.peer(startup);
  assert.equal(owner.request(200,900,9).granted,700);
  assert.equal(pool.peer(startup),undefined);
  owner.commit(700,600,6);
  Object.assign(memory,{fixed:150,live:300,mapped:600,workspace:200,swap:100,backing:50});
  host.bytes-=memory.live;
  peer.bind(empty);
  assert.deepEqual(peer.request(200,800,8),{available:250,requested:800,granted:250});
  peer.commit(250,250,3);
  assert.equal(pool.peer(startup),undefined);
  assert.throws(()=>owner.request(200,200,1),/owns scratch/);
  Object.assign(memory,empty());
  host.bytes=1000;
  assert.equal(owner.request(200,200,1).granted,200);
  owner.commit(200,200,1);
  assert.ok(pool.peer(startup));
  peer.close();
  assert.ok(pool.peer(startup));
});

test('all live consumers debit admission before dispatch and return credit on cancellation',()=>{
  const {initial:{minimum,fixed},host}=baseline;
  const pool=workspaces(()=>host);
  const primary=bind(pool);
  primary.request(minimum,minimum,1);
  primary.commit(minimum,minimum,1);
  const peers=[];
  const fits=Math.min(host.threads-1,Math.floor((host.bytes-minimum)/(fixed+minimum)));
  const sample=()=>baseline.initial;
  for(let i=0;i<fits;i++){
    const peer=pool.peer(sample);
    assert(peer);
    peers.push(peer);
  }
  assert.equal(pool.peer(sample),undefined);
  for(const peer of peers.reverse()){
    peer.close();
    assert.throws(()=>peer.request(minimum,minimum,1),/closed/);
  }
  assert.equal(primary.request(minimum,host.bytes,baseline.width).granted,host.bytes);
});

test('malformed or inconsistent claims cannot create credit',()=>{
  const pool=workspaces(()=>({bytes:100,threads:3}));
  const worker=bind(pool);
  for(const target of [-1,0,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>worker.request(1,target,1));
  assert.throws(()=>worker.commit(1,1,1));
  worker.request(1,10,3);
  assert.throws(()=>worker.request(1,2,1));
  for(const args of [[11,1,1],[10,11,1],[10,0,1],[10,1,4]])
    assert.throws(()=>worker.commit(...args));
  worker.commit(10,8,3);
  assert.equal(bind(pool).request(1,100,4).granted,92);
});

test('the issued physical demand graph binds both deliveries and retirement',async()=>{
  const {replay,verify}=await import('../tools/workspace/verify.mjs');
  const {default:data}=await import('../prism/workspace-demand/result.json',{with:{type:'json'}});
  const report=replay('prism/workspace-demand');
  assert(report.underPressure);
  assert(report.grants.some(rows=>rows.some(n=>n>report.minimum)));
  for(const mutate of [
    d=>d.teams.demands[0].granted++,
    d=>d.teams.demands.at(-1).graph++,
    d=>d.teams.demands.pop(),
    d=>d.teams.overlap[0].output+='x',
    d=>d.cold.runs[0].content='{}',
    d=>d.cold.runs[1].work.prefill++,
    d=>d.cold.observations[0].old++
  ]){
    const copy=structuredClone(data);
    mutate(copy);
    assert.throws(()=>verify(copy),String(mutate));
  }
});

test('a starting consumer pays only outstanding pages and keeps its minimum through private growth',()=>{
  const {minimum,fixed}=baseline.initial;
  const footprint=fixed+minimum;
  const memory=empty();
  const pool=workspaces(()=>({bytes:footprint*3-memory.live,threads:4}));
  const primary=bind(pool);
  const peer=pool.peer(()=>({fixed,minimum}));
  peer.bind(()=>memory);
  // One more worker can start while the first is still loading.
  memory.live=memory.fixed=fixed;
  const third=pool.peer(()=>({fixed,minimum}));
  assert.ok(third);
  assert.equal(primary.request(minimum,footprint*3,3).granted,footprint);
  primary.commit(footprint,minimum,1);
  memory.live=memory.fixed=fixed*2;
  assert.equal(primary.request(minimum,footprint*3,3).granted,minimum);
  primary.commit(minimum,minimum,1);
  third.close();
  assert.equal(peer.request(minimum,footprint*3,3).granted,minimum+footprint);
  peer.close();
  memory.live=memory.fixed=0;
  assert.equal(primary.request(minimum,footprint*3,3).granted,footprint*3);
});

test('host headroom is sampled after the last worker and contradictory ownership cannot mint credit',()=>{
  const {minimum,fixed}=baseline.initial;
  const order=[];
  const pool=workspaces(()=>{order.push('host');return {bytes:minimum+fixed,threads:3};});
  const worker=bind(pool,()=>{order.push('worker');return empty();});
  const memory=empty();
  const peer=bind(pool,()=>{order.push('peer');return memory;});
  worker.request(minimum,minimum,1);
  assert.deepEqual(order,['worker','peer','host']);
  worker.commit(minimum,minimum,1);
  for(const sample of [
    {workspace:fixed,swap:fixed,mapped:fixed},
    {live:fixed,backing:fixed,mapped:fixed}
  ]){
    Object.assign(memory,empty(),sample);
    assert.throws(()=>worker.request(minimum,minimum,1),/Contradictory/);
  }
  peer.close();
  assert.throws(()=>pool.open(-fixed));
  assert.throws(()=>pool.open(fixed,minimum+fixed));
  assert.equal(worker.request(minimum,minimum,1).granted,minimum);
});

test('the measured native application reproduces from the public sources and Console receipts',async t=>{
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {execFileSync}=await import('node:child_process');
  const {modelKappa}=await import('../src/prism/admission.mjs');
  const {default:{build}}=await import('../prism/workspace-demand/active/result.json',{with:{type:'json'}});
  if(modelKappa===build.modelKappa){
    // A materialized tree has already applied the source transformations.
    const {patchSet}=await import('../tools/release-contract.mjs');
    const {replay}=await import('../tools/workspace/verify.mjs');
    assert.equal(patchSet(),build.patchKappa);
    assert(replay('prism/workspace-demand/active').underPressure);
    execFileSync(process.execPath,['tools/workspace/check.mjs']);
    execFileSync('python3',['-IB','tools/workspace/check-update.py'],{stdio:'pipe'});
    return;
  }
  const root=mkdtempSync(join(tmpdir(),'prism-application-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  execFileSync(process.execPath,['tools/workspace/materialize.mjs',join(root,'native')]);
});
