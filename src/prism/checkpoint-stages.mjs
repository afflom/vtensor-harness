// The caller supplies only verified snapshots. A snapshot owns immutable
// source Blobs. Do not key a header by URL, tensor name, or byte length.
export function checkpointStages(gguf,planPages,prepareWeights){
  const plans=new WeakMap();
  return snapshot=>{
    if(plans.has(snapshot))return plans.get(snapshot);
    let headers=new WeakMap(),layout,assembly;
    const parser={...gguf,readHeader(blob){
      // Rewritten WASM shards can have different offsets. After assembly
      // use the real parser and let the page index own their resolution.
      if(!headers)return gguf.readHeader(blob);
      let read=headers.get(blob);
      if(!read){
        read=Promise.resolve().then(()=>gguf.readHeader(blob));
        headers.set(blob,read);
      }
      return read;
    }};
    function discard(){
      headers=undefined;
      if(plans.get(snapshot)===stages)plans.delete(snapshot);
    }
    function failed(error){
      discard();
      throw error;
    }
    const stages=Object.freeze({
      discard,
      pages(){
        return layout??=Promise.resolve().then(()=>planPages(snapshot,parser)).catch(failed);
      },
      // The host must authorize this stage independently for each load.
      weights(span){
        if(!layout)throw Error('Missing verified page layout');
        if(assembly){
          span?.bytes(0);
          return assembly;
        }
        return assembly=layout.then(()=>prepareWeights(snapshot,parser))
          .then(blobs=>{
            headers=undefined;
            span?.bytes(snapshot.size);
            return Object.freeze([...blobs]);
          }).catch(failed);
      }
    });
    plans.set(snapshot,stages);
    return stages;
  };
}
