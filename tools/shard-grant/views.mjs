// One directory per admitted reader. Index only existing runtime spans.
// All offsets remain in the coordinate space of the originating Blob.
export function directory(allow){
  const files=new Map(),owners=new WeakMap(),families=new Map();
  function known(name,blob){
    if(typeof name!=='string'||!name||!(blob instanceof Blob))throw Error('Invalid source binding');
    if(!files.has(name))return false;
    if(files.get(name)!==blob)throw Error('Replaced browser source');
    return true;
  }
  function attach(name,blob,spans){
    if(known(name,blob))return;
    const pending=new Map();
    for(const t of spans){
      if(t.kind!=='expert'||t.deferred||!t.projection)continue;
      const {family,index,consumers}=t.projection;
      if(!pending.has(family))pending.set(family,new Map());
      const group=pending.get(family);
      if(!allow(!files.has(name)&&!owners.has(t),
        !!family&&!!t.leaf&&typeof t.pack==='function'&&Number.isSafeInteger(index)&&
        Number.isSafeInteger(consumers)&&index>=0&&index<consumers,
        Number.isSafeInteger(t.start)&&t.start>=0&&Number.isSafeInteger(t.end)&&
        t.start<t.end&&t.end<=blob.size&&t.bytes===t.end-t.start&&
        Number.isSafeInteger(t.stride)&&t.stride>0&&t.bytes%t.stride===0,
        !group.has(index)&&!families.get(family)?.has(index)))throw Error('Invalid shard coordinate');
      group.set(index,t);
    }
    const record={name,blob};
    files.set(name,blob);
    for(const [family,group] of pending){
      if(!families.has(family))families.set(family,new Map());
      for(const [index,t] of group){
        families.get(family).set(index,t);
        owners.set(t,record);
      }
    }
  }
  function owner(t){
    const record=owners.get(t);
    if(!record||files.get(record.name)!==record.blob||
       families.get(t.projection.family)?.get(t.projection.index)!==t)
      throw Error('Unbound shard owner');
    return record;
  }
  function members(root,name,blob){
    const entry=owner(root);
    if(entry.name!==name||entry.blob!==blob)throw Error('Foreign projection root');
    return Array.from(families.get(root.projection.family).values());
  }
  return {attach,owner,known,members};
}

export function descriptor(name,offsets,frames){
  return {name,offsets,grants:frames.map(({file,extent,authority,start,length,stride,retention,projection,seal})=>
    ({file,extent,authority,start,length,stride,retention,projection,seal}))};
}

// Equal offsets can belong to distinct source files. Run the original
// interval check separately in each file without altering numerical order.
export function byFile(name,batch){
  if(batch[0].file!==name)throw Error('Wrong projection root');
  const groups=new Map();
  for(const frame of batch){
    const {file,extent,start,length,source}=frame;
    if(typeof file!=='string'||!file||!Number.isSafeInteger(extent)||start>extent-length||
       !(source instanceof Blob)||source.size!==length)throw Error('Invalid shard interval');
    if(!groups.has(file))groups.set(file,[]);
    const group=groups.get(file);
    if(group.length&&group[0].extent!==extent)throw Error('Changed shard extent');
    group.push(frame);
  }
  return groups.values();
}
