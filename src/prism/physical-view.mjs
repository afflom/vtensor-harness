// Immutable, logical byte intervals. Concatenation and slicing are metadata
// operations. Only an actual read or transfer grants a physical Blob.
export function viewDomain(coordinate){
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const ranges=new WeakMap();
  const check=(ok)=>{if(!ok)throw Error('Invalid volume view');};
  function lookup(entries,pos){
    let lo=0,hi=entries.length;
    while(lo<hi){
      const mid=lo+Math.floor((hi-lo)/2);
      if(entries[mid].end<=pos)lo=mid+1;
      else hi=mid;
    }
    return lo;
  }
  function* spans(view,start,end){
    const entries=ranges.get(view);
    check(entries&&valid(start)&&valid(end)&&start<=end&&end<=view.size);
    for(let i=lookup(entries,start);start<end;i++){
      const e=entries[i],limit=Math.min(e.end,end);
      yield [e.file,e.at+start-e.begin,limit-start];
      start=limit;
    }
  }
  function* parts(items){
    for(const part of items){
      if(ranges.has(part))yield* spans(part,0,part.size);
      else{
        check(part instanceof Uint8Array);
        if(part.byteLength)yield [new Blob([part]),0,part.byteLength];
      }
    }
  }
  class View{
    constructor(entries,name){
      let size=0;
      const rows=[];
      for(const [file,at,width] of entries){
        check(file instanceof Blob&&valid(at)&&valid(width)&&width>0&&at<=file.size-width&&valid(size+width));
        rows.push({file,at,begin:size,end:size+width});
        size+=width;
      }
      this.size=size;
      if(name!==undefined)this.name=name;
      ranges.set(this,rows);
      Object.freeze(this);
    }
    slice(start=0,end=this.size){return new View(spans(this,start,end));}
    arrayBuffer(){return read(this,0,this.size).arrayBuffer();}
  }
  Object.freeze(View.prototype);
  function read(view,start,end){
    const list=[];
    for(const [file,at,width] of spans(view,start,end))
      list.push(Blob.prototype.slice.call(file,at,at+width));
    return list.length===1?list[0]:new Blob(list);
  }
  function grant(view,start,end,width){
    // Prove the affine law over the complete ordered projection without
    // constructing any leaf Blob. Runs can include adjacent tensor data.
    const size=end-start;
    check(valid(width)&&width>0&&size>0&&size%width===0);
    let owner,base,pitch,offset=0;
    for(const [file,at,bytes] of spans(view,start,end)){
      check(bytes%width===0);
      if(!offset){owner=file;base=at;}
      check(file===owner);
      if(pitch===undefined&&(offset||bytes>width))
        pitch=offset?at-base:width;
      if(pitch!==undefined){
        check(valid(pitch)&&pitch>=width&&(bytes===width||pitch===width));
        const [physical]=coordinate(offset,width,pitch);
        check(valid(physical)&&at-base===physical);
      }
      offset+=bytes;
    }
    check(offset===size);
    if(size===width)pitch=width;
    const [,limit]=coordinate(size-width,width,pitch);
    check(valid(limit)&&base<=owner.size-limit);
    return {data:Blob.prototype.slice.call(owner,base,base+limit),size,width,pitch};
  }
  function source(file,runs,metadata,position,length){
    function* map(){
      if(length)yield [metadata,position,length];
      for(const [a,b] of runs)yield [file,a,b-a];
    }
    return new View(map());
  }
  return Object.freeze({source,read,grant,owns:x=>ranges.has(x),
    join:(items,name)=>new View(parts(items),name)});
}

// Executed in the worker and its verifier lanes, after structured clone.
// The proof cache and receipts continue to use the original logical offset.
export function leafDomain(coordinate){
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  function accepts(source,width){
    if(!source||!(source.data instanceof Blob)||!valid(width)||!width||source.width!==width||
       !valid(source.size)||!source.size||source.size%width||!valid(source.pitch)||source.pitch<width)return false;
    const [,end]=coordinate(source.size-width,width,source.pitch);
    return valid(end)&&end===source.data.size;
  }
  function leaf(source,relative,width){
    if(!accepts(source,width)||!valid(relative)||relative%width||relative>source.size-width)
      throw Error('Invalid physical coordinate');
    const [start,end]=coordinate(relative,width,source.pitch);
    return Blob.prototype.slice.call(source.data,start,end);
  }
  return {accepts,leaf};
}
