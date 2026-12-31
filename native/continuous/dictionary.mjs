// The catalog and layout are immutable operands of the admitted contraction.
// Bind the ordinal domain before a selection exists. No checkpoint leaf is
// touched here. A catalog identity alone is never a witness for payload bytes.
import {identity} from '../../src/prism/intent.mjs';
import {tensorBindings} from '../../src/prism/application.mjs';

const positive=n=>Number.isSafeInteger(n)&&n>0;
const requireFact=(valid,why)=>{if(!valid)throw Error(why);};
const hex=Array.from({length:2**(Uint8Array.BYTES_PER_ELEMENT*8)},(_,i)=>i.toString(16).padStart(2,'0'));

export function compileDictionary({catalog,layout,shards,root,units,paging}){
  requireFact(root===layout.root && root===catalog.root && identity(layout)===paging.layout &&
    identity(catalog)===paging.catalog && positive(units) && shards.length===catalog.shards.length &&
    identity(shards.map(({bytes,kappa})=>({bytes,kappa})))===root,'Unbound dictionary');
  const role=tensorBindings(layout.layout);
  const byName=new Map(),families=new Map(),fixed=[];
  const colon=root.indexOf(':');
  const prefix=root.slice(0,colon+1),width=(root.length-prefix.length)/2;
  requireFact(positive(colon)&&positive(width),'Unknown digest domain');
  let dictionaryBytes=0,coordinates=0;
  for(const [shard,{entries}] of catalog.shards.entries()){
    let cursor=0;
    const ranges=[];
    for(const {name,start,stride,leaves} of entries){
      const end=start+stride*units;
      const slot=role(name);
      requireFact(slot?.kind==='expert' && slot.projection && !byName.has(name) &&
        Number.isSafeInteger(start) && start>=cursor && positive(stride) &&
        positive(end) && end<=shards[shard].bytes,'Invalid operand extent');
      if(start>cursor)ranges.push(Object.freeze([cursor,start]));
      cursor=end;
      const binary=atob(leaves);
      requireFact(binary.length===width*units,'Incomplete operand dictionary');
      // The flat address string supports indexed slices without decoding
      // or reformatting bytes at each eviction and subsequent visit.
      const labels=Array.from(binary,c=>hex[c.charCodeAt(0)]).join('');
      const digits=width*2;
      const leaf=index=>{
        requireFact(Number.isSafeInteger(index)&&index>=0&&index<units,'Invalid expert index');
        return prefix+labels.slice(index*digits,(index+1)*digits);
      };
      const {family,index,consumers}=slot.projection;
      let group=families.get(family);
      if(!group)families.set(family,group=new Map());
      requireFact(!group.has(index),'Multiply bound projection');
      const item=Object.freeze({name,start,stride,shard,units,leaf,index,consumers,family});
      byName.set(name,item);
      group.set(index,item);
      coordinates+=units;
      dictionaryBytes+=binary.length;
    }
    if(cursor<shards[shard].bytes)ranges.push(Object.freeze([cursor,shards[shard].bytes]));
    fixed.push(Object.freeze(ranges));
  }
  for(const entry of layout.layout)if(entry.kind==='expert')
    requireFact(byName.has(entry.name),'Unresolved operand');
  for(const group of families.values())for(const item of group.values())
    requireFact(group.size===item.consumers,'Incomplete routed operation');
  const key=identity({root,catalog:paging.catalog,layout:paging.layout,units});
  return Object.freeze({key,root,units,width,fixed:Object.freeze(fixed),coordinates,dictionaryBytes,
    lookup:name=>byName.get(name),entries:()=>byName.values(),
    selection(name,ordinals){
      const item=byName.get(name);
      requireFact(item!==undefined,'Unadmitted operand');
      const group=families.get(item.family);
      return Array.from({length:group.size},(_,i)=>{
        const sibling=group.get(i);
        return {item:sibling,addresses:ordinals.map(index=>sibling.leaf(index))};
      });
    }});
}
