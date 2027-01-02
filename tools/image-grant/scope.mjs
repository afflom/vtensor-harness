// One registry per admitted reader. Names label independent offset domains.
// Only the reader that resolved the Blob may introduce a physical owner.
export function scope(){
  const names=new Map(),files=new WeakMap(),owners=new WeakMap(),families=new Map();
  async function register(name,blob,index){
    if(typeof name!=='string'||!name||!(blob instanceof Blob))throw Error('Missing source identity');
    if(names.has(name)||files.has(blob)){
      if(names.get(name)!==blob||files.get(blob)!==name)throw Error('Rebound source');
      return;
    }
    const spans=await index(blob);
    // Registration is serialized by the reader's transfer queue.
    const owner={name,blob};
    for(const t of spans){
      if(t.kind!=='expert'||t.deferred)continue;
      if(!t.projection){owners.set(t,owner);continue;}
      const {family,index}=t.projection;
      if(!family||!Number.isSafeInteger(index)||index<0||owners.has(t))
        throw Error('Invalid projection identity');
      let group=families.get(family);
      if(!group)families.set(family,group=new Map());
      if(group.has(index))throw Error('Ambiguous projection ownership');
      group.set(index,t);
      owners.set(t,owner);
    }
    names.set(name,blob);
    files.set(blob,name);
  }
  function resolve(root,name,blob){
    const owner=owners.get(root);
    if(!owner||owner.name!==name||owner.blob!==blob)throw Error('Unbound source');
    if(!root.projection)return [root];
    return Array.from(families.get(root.projection.family).values());
  }
  return {register,resolve,bound:(name,blob)=>names.get(name)===blob,owner:t=>owners.get(t)};
}

// Retain the original verifier's ordering, geometry, capacity and authority
// checks. Its overlap test applies within each file's coordinate space.
export function scopedManifest(name,offsets,frames,manifest){
  return {...manifest(name,offsets,frames),sources:frames.map(g=>g.name)};
}
export function disjoint(batch,name){
  if(batch[0].name!==name)throw Error('Wrong grant root');
  const domains=new Map();
  for(const g of batch){
    if(typeof g.name!=='string'||!g.name)throw Error('Missing grant source');
    let spans=domains.get(g.name);
    if(!spans)domains.set(g.name,spans=[]);
    spans.push(g);
  }
  for(const spans of domains.values()){
    spans.sort((a,b)=>a.start-b.start);
    for(let i=1;i<spans.length;i++)
      if(spans[i].start<spans[i-1].start+spans[i-1].length)throw Error('Overlapping projection grants');
  }
}
