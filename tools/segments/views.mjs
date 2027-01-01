// Compile a proof cursor over an immutable dictionary. The caller only
// sees a digest for the requested group, never a mutable digest buffer.
export function cursor(table,width,shard){
  const {leaves,segments}=table;
  const choices=new Map();
  let stage=0;
  for(const segment of segments){
    const {name,offset,bytes,stride,block,units}=segment;
    const count=Math.ceil(bytes/block);
    const base=stage;
    stage+=count*width;
    if(choices.has(name)||![bytes,stride,units,block,width].every(n=>Number.isSafeInteger(n)&&n>0)||
      block%stride||stride*units!==bytes||!Number.isSafeInteger(stage))
      throw Error('Invalid row proof geometry');
    choices.set(name,{shard,offset,bytes,stride,units,block,digest(index){
      if(!Number.isSafeInteger(index)||index<0||index>=count)throw Error('Unknown verification segment');
      // A Base64 quartet encodes three bytes. Slice complete quartets
      // including those shared by adjacent addresses, then select this one.
      const at=base+index*width;
      const part=at%3;
      const binary=atob(leaves.slice(4*Math.floor(at/3),4*Math.ceil((at+width)/3)));
      if(binary.length<part+width)throw Error('Truncated row proof');
      let text='blake3:';
      for(let i=part;i<part+width;i++)text+=binary.charCodeAt(i).toString(16).padStart(2,'0');
      return text;
    }});
  }
  if(stage&&leaves.length!==4*Math.ceil(stage/3))throw Error('Incomplete row dictionary');
  return choices;
}

export function bindRows(catalog,entries,shard,name,start,bytes,stride,units){
  const proof=catalog.get(name);
  if(!proof||entries.has(name)||proof.shard!==shard||proof.offset!==start||
    proof.bytes!==bytes||proof.stride!==stride||proof.units!==units)
    throw Error('Unbound indexed rows');
  catalog.delete(name);
  return proof;
}

// Pair the existing physical input stage with the exact logical rows it
// serves. Read a given group at most once per selection. No ordinal is
// inferred from a previous activation.
export function selectRows(tensor,offsets,stride,slotBytes,live){
  const {start,end,proof}=tensor;
  if(!proof||stride!==proof.stride||end-start!==proof.bytes||proof.block>slotBytes)
    throw Error('Invalid row verification grant');
  const groups=new Map(),parts=new Map();
  for(const off of offsets){
    const relative=off-start;
    if(!Number.isSafeInteger(off)||relative<0||relative%stride||off+stride>end||parts.has(off))
      throw Error('Row outside verified selection');
    const index=Math.floor(relative/proof.block);
    let group=groups.get(index);
    if(!group){
      const base=start+index*proof.block;
      const length=Math.min(proof.block,end-base);
      const expected=proof.digest(index);
      group={start:base,length,expected,skip:0,rows:[],resident:live(expected)?expected:null};
      groups.set(index,group);
    }
    const row={skip:off-group.start,target:new Uint8Array(stride)};
    parts.set(off,row);
    group.rows.push(row);
  }
  const runs=Array.from(groups.values(),part=>({
    start:part.start,length:part.length,resident:part.resident,parts:[part]}));
  return {runs,parts};
}

export function projectRows(part,bytes){
  if(bytes.length!==part.length)throw Error('Incomplete resident segment');
  for(const {target,skip} of part.rows)
    target.set(bytes.subarray(skip,skip+target.length));
}
