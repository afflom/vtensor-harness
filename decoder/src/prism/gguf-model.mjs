// Decode the same authenticated GGUF records on every host.
import {declaredArchitecture,dimension,field} from './context.mjs';
import {identity} from './intent.mjs';
import {readHeader} from './gguf.mjs';
import manifest from '../../prism/qwen.json' with {type:'json'};
function check(ok,name='tensor'){if(!ok)throw Error('Invalid checkpoint '+name);}
const equal=(a,b,label)=>check(a===b,label);

export async function authenticatedHeaders(lease){
  check(lease.headers?.length===manifest.shards.length,'shards');
  const headers=[];
  for(const [i,size] of lease.headers.entries()){
    const bytes=lease.header(i,0,size);
    const header=await readHeader({size,slice:(start,end)=>({
      arrayBuffer:()=>start===0&&end===size?bytes:bytes.slice(start,end)
    })});
    lease.check();
    equal(header.dataStart,size,'alignment');
    headers.push({header,size:manifest.shards[i].bytes});
  }
  return headers;
}

export function interpret(headers){
  const header=headers[0].header,arch=declaredArchitecture(header);
  equal(arch,manifest.architecture);
  const size=name=>dimension(header,arch+'.'+name);
  const value=(name,kind)=>field(header,arch+'.'+name,kind);
  function float(name){
    const view=value(name,6);
    check(view.byteLength===Float32Array.BYTES_PER_ELEMENT,name);
    return view.getFloat32(0,true);
  }
  function array(name,type){
    const bytes=value(name,9);
    equal(bytes.getUint32(0,true),type,name);
    const count=Number(bytes.getBigUint64(4,true)),width=({5:4,7:1,10:8})[type];
    equal(bytes.byteLength,12+count*width,name);
    return Array.from({length:count},(_,j)=>{
      const at=12+j*width;
      if(type===5)return bytes.getInt32(at,true);
      if(type===7){check(bytes.getUint8(at)<=1);return Boolean(bytes.getUint8(at));}
      const n=Number(bytes.getBigUint64(at,true));
      check(Number.isSafeInteger(n));
      return n;
    });
  }
  const parameters={h:size('embedding_length'),streams:size('hyper_connection.count'),
    lo:size('hyper_connection.low_rank'),epsilon:float('attention.layer_norm_rms_epsilon'),
    expert:size('expert_count'),slot:size('expert_used_count'),ff:size('expert_feed_forward_length'),
    shared:size('expert_shared_feed_forward_length'),kernel:size('ssm.conv_kernel'),
    d:size('ssm.state_size'),heads:size('ssm.time_step_rank'),groups:size('ssm.group_count'),
    inner:size('ssm.inner_size'),layers:size('block_count'),predictions:size('nextn_predict_layers'),
    recurrent:array('attention.recurrent_layers',7),compression:array('attention.compress_ratios',5),
    attention:{heads:size('attention.head_count'),groups:size('attention.head_count_kv'),
      d:size('attention.key_length'),idxHeads:size('attention.indexer.head_count'),
      idx:size('attention.indexer.key_length'),top:size('attention.indexer.top_k'),
      rotary:size('rope.dimension_count'),theta:float('rope.freq_base')},
    embedding:{layers:array('ple.layers',5),ngram:size('ple.ngram_size'),perOrder:size('ple.heads_per_ngram'),
      kernel:size('ple.conv_kernel'),feature:size('embedding_length_per_layer_input'),
      eos:size('ple.eos_token_id'),multipliers:array('ple.layer_multipliers',10),
      offsets:array('ple.head_offsets',10),buckets:array('ple.head_vocab_sizes',10)}};
  equal(parameters.attention.d,size('attention.value_length'));
  const operands=[];
  equal(headers.length,manifest.shards.length);
  for(const [i,{header:{tensors,dataStart},size}] of headers.entries()){
    equal(size,manifest.shards[i].bytes);
    const source=manifest.shards[i].sha256;
    const order=tensors.toSorted((a,b)=>a.offset-b.offset);
    for(const [j,t] of order.entries()){
      const b=new DataView(t.raw.buffer,t.raw.byteOffset,t.raw.byteLength);
      const at=8+Number(b.getBigUint64(0,true)),rank=b.getUint32(at,true);
      check(at+8+rank*8===b.byteLength,t.name);
      const shape=Array.from({length:rank},(_,i)=>Number(b.getBigUint64(at+4+i*8,true)));
      const format=b.getUint32(at+4+rank*8,true);
      const offset=dataStart+t.offset;
      const bytes=(j+1<order.length?dataStart+order[j+1].offset:size)-offset;
      check(bytes>0&&offset>=dataStart&&offset+bytes<=size);
      operands.push({name:t.name,shape,format,offset,bytes,source,address:identity({sha256:source,offset,bytes})});
    }
  }
  return {parameters,operands};
}
