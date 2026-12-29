import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {availableParallelism} from 'node:os';

// The OS charges the shared read-only mappings once. Quote additional
// private pages and unfulfilled workspace reservations separately.
export function capacity(read=path=>readFileSync(path,'utf8'),threads=availableParallelism()){
  const match=read('/proc/meminfo').match(/^MemAvailable:\s+(\d+) kB$/m);
  if(!match)throw Error('No memory evidence');
  let bytes=Number(match[1])*1024;
  const group=read('/proc/self/cgroup').split('\n').find(s=>s.startsWith('0::/'));
  if(group){
    const root='/sys/fs/cgroup';
    for(let dir=join(root,group.slice(3));;dir=dirname(dir)){
      if(dir!==root&&!dir.startsWith(root+'/'))throw Error('Invalid cgroup');
      function field(name){
        try{return read(join(dir,name)).trim();}
        catch(error){if(error.code!=='ENOENT')throw error;}
      }
      const cpu=field('cpu.max')?.split(/\s+/);
      if(cpu&&cpu[0]!=='max')threads=Math.min(threads,Math.ceil(Number(cpu[0])/Number(cpu[1])));
      const limits=['memory.high','memory.max'].map(field).filter(v=>v!==undefined&&v!=='max');
      if(limits.length){
        const number=v=>{
          if(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v)))throw Error('Invalid cgroup evidence');
          return Number(v);
        };
        const bound=Math.min(...limits.map(number));
        // Verification can populate the cgroup's file cache before the
        // first request arrives. Only clean, inactive file pages can be
        // displaced for a required workspace. Optional rank retention uses
        // its own stricter physical charge. Never add to host MemAvailable.
        const stats=new Map(field('memory.stat').split('\n').map(line=>line.split(/\s+/)));
        const count=name=>number(stats.get(name));
        const file=count('file')-count('shmem');
        const idle=Math.min(count('inactive_file'),file)-count('file_dirty')-count('file_writeback');
        const used=number(field('memory.current'));
        const charged=Math.max(0,used-Math.max(0,idle));
        bytes=Math.min(bytes,Math.max(0,bound-charged));
      }
      if(dir===root)break;
    }
  }
  if(!Number.isSafeInteger(bytes)||!Number.isSafeInteger(threads)||threads<=0)throw Error('Invalid resource evidence');
  return {bytes,threads};
}

// smaps is one ownership sample. Count the resident anonymous set once.
// Swapped pages still require headroom on return. A graph reservation is
// additional demand only to the extent that its pages are not yet charged.
export function workingSet(smaps,graph,minimum){
  let live=0,swap=0,workspace=0,backing=0,mapped=0,compute=false;
  for(const line of smaps.split('\n')){
    if(/^[0-9a-f]+-[0-9a-f]+ /.test(line)){
      compute=line.endsWith('[anon:prism-workspace]');
      continue;
    }
    const entry=/^(Anonymous|Swap|Size):\s+(\d+) kB$/.exec(line);
    if(!entry)continue;
    const bytes=Number(entry[2])*1024;
    if(entry[1]==='Size'){
      if(compute)mapped+=bytes;
    }else if(entry[1]==='Swap'){
      swap+=bytes;
      if(compute)backing+=bytes;
    }else{
      live+=bytes;
      if(compute)workspace+=bytes;
    }
  }
  const fixed=live-workspace+swap-backing;
  const quote=fixed+Math.max(mapped,graph);
  if(![graph,live,swap,mapped,fixed,quote].every(n=>Number.isSafeInteger(n)&&n>=0)||
      !live||workspace+backing>mapped)throw Error('Invalid worker memory evidence');
  return {live,quote,minimum,fixed,workspace,backing,mapped,swap};
}

export function quote({threads,bytes},primary,held){
  const count=held.size+1;
  if(count>=threads)return;
  const root=primary();
  // Admission must prove that even the smallest causal graph fits. A
  // positive remainder does not imply that any work can execute in it.
  if(!Number.isSafeInteger(root.minimum)||root.minimum<=0)return;
  let free=bytes-(root.quote-root.live);
  let next=root.quote;
  for(const entry of held){
    const other=entry.measure?.();
    if(other)next=Math.max(next,other.quote);
    free-=other?Math.max(other.quote,entry.bytes)-other.live:entry.bytes;
  }
  const grant=Math.min(free,next);
  if(grant-root.fixed>=root.minimum)return {bytes:grant,graph:grant-root.fixed};
}
