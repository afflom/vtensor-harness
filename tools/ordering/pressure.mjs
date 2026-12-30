// Replay the observed pressure against a reconstructed release, with no
// dependency on the test host's page cache or cgroup hierarchy.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import sample from '../../prism/ordering/pressure.json' with {type:'json'};
import control from '../../prism/coordinates/result.json' with {type:'json'};

export async function replay(tree){
  const load=name=>import(pathToFileURL(resolve(tree,'src/host/'+name+'.mjs')));
  const {capacity}=await load('capacity'),{workspaces}=await load('workspace');
  const {minimum}=control.teams.workspace.initial;
  const {max,current,...stats}=sample;
  const root='/sys/fs/cgroup/';
  const files={
    '/proc/self/cgroup':'0::/parent/team',
    '/proc/meminfo':'MemAvailable: '+max/1024+' kB',
    [root+'parent/team/memory.max']:String(max),
    [root+'parent/team/memory.current']:String(current)
  };
  const stat=entries=>Object.entries(entries).map(([k,v])=>k+' '+v).join('\n');
  const field=root+'parent/team/memory.stat';
  files[field]=stat(stats);
  const read=path=>{
    if(path in files)return files[path];
    throw Object.assign(Error(path),{code:'ENOENT'});
  };
  const snapshot=required=>capacity(read,control.teams.maximum,required);
  const idle=snapshot(0).bytes;
  assert.equal(idle,max-current+stats.inactive_file);
  assert(idle<minimum);
  assert.equal(snapshot(minimum).bytes,minimum);
  const pool=workspaces(snapshot);
  assert.equal(pool.peer(()=>({minimum,fixed:0})),undefined);
  const open=()=>{
    const slot=pool.open();
    slot.bind(()=>({fixed:0,mapped:0,live:0,workspace:0,backing:0,swap:0}));
    return slot;
  };
  const first=open();
  assert.equal(first.request(minimum,max,1).granted,minimum);
  first.commit(minimum,minimum,1);
  const second=open();
  // The parent can cover either child individually. It cannot grant
  // the same remaining byte to both at the join.
  files[root+'parent/memory.high']=String(minimum*2-1);
  files[root+'parent/memory.current']='0';
  files[root+'parent/memory.stat']=stat(stats);
  assert.throws(()=>second.request(minimum,max,1),/Insufficient/);
  files[root+'parent/memory.high']=String(minimum*2);
  assert.equal(second.request(minimum,max,1).granted,minimum);
  second.close();
  for(const key of ['shmem','file_dirty','file_writeback']){
    files[field]=stat({...stats,[key]:stats.file});
    assert.throws(()=>first.request(minimum,max,1),/Insufficient/);
  }
  files[field]=stat({...stats,active_file:0});
  assert.throws(()=>first.request(minimum,max,1),/Insufficient/);
  files[field]=stat(stats);
  files['/proc/meminfo']='MemAvailable: '+(minimum/1024-1)+' kB';
  assert.throws(()=>first.request(minimum,max,1),/Insufficient/);
  first.close();
  return {idle,minimum};
}
if(import.meta.main)console.log(await replay(process.argv[2]));
