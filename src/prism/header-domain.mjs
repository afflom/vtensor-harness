// Receiver capabilities are exact Blob identities. Neither filenames nor
// an equal length can acquire an emitted file's index or a writer's range.
export function headerDomain(binding,coordinate,parse){
  const merged=new WeakMap(),indices=new WeakMap();
  const require=ok=>{if(!ok)throw Error('Unbound header view');};
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  async function read(blob,width){
    require(blob instanceof Blob&&natural(width)&&width>0&&width<blob.size);
    const data=await Blob.prototype.slice.call(blob,0,width).arrayBuffer();
    require(data.byteLength===width);
    const h=parse(new Uint8Array(data));
    require(h.dataStart===width&&natural(h.alignment)&&h.alignment>0);
    return h;
  }
  async function source(blob,snapshot,i){
    const extent=binding.original[i];
    require(natural(i)&&extent&&blob.size===extent.size&&snapshot?.root===binding.root&&
      snapshot.catalog===binding.catalog&&snapshot.segmentProof===binding.segmentProof);
    require((await snapshot.open())[i]===blob);
    const header=await read(blob,extent.header);
    require(header.alignment===extent.alignment);
    return header;
  }
  function join(header,parts){
    const blob=new Blob([header,...parts]);
    merged.set(blob,header.byteLength);
    return blob;
  }
  function publish(file,header,group,origin){
    require(file instanceof Blob&&header instanceof Uint8Array&&header.length>0&&
      group.length>0&&natural(origin)&&!indices.has(file));
    const dataStart=header.byteLength;
    let previous=-1;
    const tensors=group.map(({name,offset:source})=>{
      const [offset,start]=coordinate(source,origin,dataStart);
      require(natural(source)&&natural(offset)&&natural(start)&&start<file.size&&
        (previous<0?offset===0:offset>previous));
      previous=offset;
      return Object.freeze({name,offset});
    });
    indices.set(file,Object.freeze({dataStart,tensors:Object.freeze(tensors)}));
    return file;
  }
  function index(blob){
    const view=indices.get(blob);
    require(view);
    return view;
  }
  return Object.freeze({source,join,acquire:blob=>read(blob,merged.get(blob)),publish,index});
}
