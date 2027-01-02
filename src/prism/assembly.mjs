// The authenticated directory describes immutable byte sources. A grant is
// local to one selection. Concurrent resolutions have independent journals.
export function assemblyDomain(cut){
  const grants=new WeakMap();
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const require=ok=>{if(!ok)throw Error('Invalid assembly dependency');};
  function grant(model,file,metadata,plan){
    const owner={};
    let position=0;
    const result=plan.shards.map(({header,runs},shard)=>{
      const size=model.shards[shard].bytes;
      require(valid(header)&&header<=metadata.size-position&&valid(size)&&size>0);
      const view=Object.freeze({size});
      grants.set(view,{owner,file,metadata,position,header,runs,shard});
      position+=header;
      return view;
    });
    require(position===metadata.size);
    return result;
  }
  function bind(blobs,jobs){
    // A native checkpoint already supplies the complete ordered Blob.
    if(blobs.every(blob=>blob instanceof Blob))return {
      requests:jobs.map(job=>({...job,source:blobs[job.shard]})),finish:()=>blobs
    };
    const owner=grants.get(blobs[0])?.owner;
    require(owner&&jobs.length>0);
    const deferred=[],fixed=new Map();
    const pieces=blobs.map((view,shard)=>{
      const entry=grants.get(view);
      require(entry?.owner===owner&&entry.shard===shard);
      const {file,metadata,header,position,runs}=entry;
      const order=jobs.filter(j=>j.shard===shard).sort((a,b)=>a.start-b.start);
      let cursor=0,index=0,pending;
      const parts=[];
      function add(source,start,end){
        require(valid(start)&&valid(end)&&start<end&&end<=source.size);
        while(start<end){
          const job=order[index];
          if(job)require(valid(job.start)&&valid(job.bytes)&&job.bytes>0&&job.start<=view.size-job.bytes);
          if(!pending&&job?.start===cursor)pending=[];
          const limit=pending?job.start+job.bytes:job?.start??view.size;
          const count=Math.min(end-start,limit-cursor);
          require(count>0);
          const from=start,to=start+count;
          const slice=()=>Blob.prototype.slice.call(source,from,to);
          if(pending)pending.push(slice());
          else{
            const slot=parts.length;
            parts.push(null);
            deferred.push(()=>{parts[slot]=slice();});
          }
          start+=count;
          cursor+=count;
          if(pending&&cursor===limit){
            const part=pending.length===1?pending[0]:new Blob(pending);
            require(part.size===job.bytes&&!fixed.has(job));
            fixed.set(job,part);
            parts.push(part);
            pending=undefined;
            index++;
          }
        }
      }
      if(header)add(metadata,position,position+header);
      for(const [a,b] of runs)add(file,a,b);
      require(cursor===view.size&&!pending&&index===order.length);
      return parts;
    });
    require(fixed.size===jobs.length&&valid(deferred.length*jobs.length));
    let issued=0,prepared=0;
    const requests=jobs.map(job=>{
      let sent=false;
      return {...job,source:fixed.get(job),start:0,prepare(){
        require(!sent);
        sent=true;
        const limit=cut(++issued,jobs.length,deferred.length);
        require(valid(limit)&&limit>=prepared&&limit<=deferred.length);
        while(prepared<limit)deferred[prepared++]();
      }};
    });
    function finish(){
      require(issued===jobs.length&&prepared===deferred.length);
      return pieces.map((parts,i)=>{
        const blob=new Blob(parts);
        require(blob.size===blobs[i].size);
        return blob;
      });
    }
    return {requests,finish};
  }
  return Object.freeze({grant,bind,accepts:view=>view instanceof Blob||grants.has(view)});
}
