// Page-side authority is local to a single reader incarnation. A selection
// only ever references an opened tensor. The page retains its own leaf
// function, never the worker's transferred backing.
export function receipts(pages,addresses,debit,payloadKappa,viewAddress){
  const grants=[],opened=new WeakSet();
  function resolve(authority,offsets,stride,first){
    const grant=grants[authority];
    if(!Number.isSafeInteger(authority)||!grant||stride!==grant.tensor.stride||
       !Array.isArray(offsets)||!offsets.length||new Set(offsets).size!==offsets.length)
      throw Error('Invalid dictionary receipt');
    const {tensor,name}=grant;
    if(offsets.length>tensor.retention||offsets.length>pages.routingWidth)
      throw Error('Invalid expert request');
    debit('storageBytes',pages.workspaceBytes,offsets.length*stride);
    const frames=offsets.map(offset=>{
      if(!Number.isSafeInteger(offset)||offset<tensor.start||offset>tensor.end-stride||(offset-tensor.start)%stride)
        throw Error('Gather crosses tensor');
      return addresses.resolve(tensor,name,offset,stride,'expert');
    });
    return {authority,offsets,role:'expert',stride,first,views:frames.map(f=>f.view),keys:new Set(frames.map(f=>f.payload))};
  }
  function open(tensor,name,blob,offsets,stride){
    if(opened.has(tensor)||tensor.deferred||!tensor.leaf||tensor.stride!==stride||
       tensor.retention!==pages.routingWidth)throw Error('Invalid dictionary authority');
    const authority=grants.length;
    grants.push({tensor,name});
    const pending=resolve(authority,offsets,stride,true);
    const table=tensor.pack(),start=tensor.start,length=tensor.bytes;
    const seal=viewAddress(payloadKappa(table),name,start,stride,'expert-catalog',length);
    opened.add(tensor);
    return {pending,frame:{source:blob.slice(start,tensor.end),start,length,projection:tensor.projection,
      retention:tensor.retention,authority,table,seal}};
  }
  function accept(pending,selection,stride){
    const {authority,offsets}=selection??{};
    if(!pending)return resolve(authority,offsets,stride,false);
    if(authority!==pending.authority||!Array.isArray(offsets)||offsets.length!==pending.offsets.length||
       pending.offsets.some((v,i)=>offsets[i]!==v))throw Error('Mismatched dictionary opening');
    return pending;
  }
  return {open,accept};
}
