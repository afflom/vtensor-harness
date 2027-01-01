// The fixed-frame producer discloses its source and actual range. The
// receiver still derives the view from the requested size, role and payload.
export function coordinate(address,modelKappa,weights,name,size,offset,length){
  return address({modelKappa,weights,name,size,offset,length,role:'fixed-frame'});
}

// Each sorted record is the coordinate digest followed by the payload
// digest. Nothing in this table is a storage location or a proof of receipt.
export function directory({prefix,width,encoded,seal,bytes},hash){
  const data=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const step=width+width;
  if(!Number.isSafeInteger(width)||width<=0||!data.length||data.length!==bytes||
      data.length%step||hash(data)!==seal)throw Error('Unbound fixed frame directory');
  const digits=Array.from({length:1<<(Uint8Array.BYTES_PER_ELEMENT*8)},(_,n)=>n.toString(16).padStart(2,'0'));
  function key(start){
    let value=prefix;
    for(let i=start;i<start+width;i++)value+=digits[data[i]];
    return value;
  }
  return id=>{
    let low=0,high=data.length/step;
    while(low<high){
      const mid=low+Math.floor((high-low)/2),at=mid*step;
      const found=key(at);
      if(found===id)return key(at+width);
      if(found<id)low=mid+1;
      else high=mid;
    }
  };
}
