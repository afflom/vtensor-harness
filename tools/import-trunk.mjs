import assert from 'node:assert/strict';
import {checkpointHeaders} from './checkpoint-headers.mjs';
import {declaredArchitecture,dimension} from '../src/prism/context.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import manifest from '../prism/qwen.json' with {type:'json'};

export function interpret(headers){
  const header=headers[0].header,arch=declaredArchitecture(header);
  assert.equal(arch,manifest.architecture);
  const size=name=>dimension(header,arch+'.'+name);
  function field(name,expected){
    const matches=header.kvs.filter(k=>k.key===arch+'.'+name);
    assert.equal(matches.length,1,name);
    const bytes=Buffer.from(matches[0].raw);
    const at=8+Number(bytes.readBigUInt64LE());
    assert.equal(bytes.readUInt32LE(at),expected,name);
    return bytes.subarray(at+4);
  }
  const float=name=>field(name,6).readFloatLE();
  function array(name,type){
    const bytes=field(name,9);
    assert.equal(bytes.readUInt32LE(),type,name);
    const count=Number(bytes.readBigUInt64LE(4)),width=({5:4,7:1,10:8})[type];
    assert.equal(bytes.length,12+count*width,name);
    return Array.from({length:count},(_,j)=>{
      const at=12+j*width;
      if(type===5)return bytes.readInt32LE(at);
      if(type===7){assert.ok(bytes[at]<=1);return Boolean(bytes[at]);}
      const n=Number(bytes.readBigUInt64LE(at));
      assert.ok(Number.isSafeInteger(n));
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
  assert.equal(parameters.attention.d,size('attention.value_length'));
  const operands=[];
  assert.equal(headers.length,manifest.shards.length);
  for(const [i,{header:{tensors,dataStart},size}] of headers.entries()){
    assert.equal(size,manifest.shards[i].bytes);
    const source=manifest.shards[i].sha256;
    const order=tensors.toSorted((a,b)=>a.offset-b.offset);
    for(const [j,t] of order.entries()){
      const b=Buffer.from(t.raw),at=8+Number(b.readBigUInt64LE()),rank=b.readUInt32LE(at);
      const shape=Array.from({length:rank},(_,i)=>Number(b.readBigUInt64LE(at+4+i*8)));
      const format=b.readUInt32LE(at+4+rank*8);
      const offset=dataStart+t.offset;
      const bytes=(j+1<order.length?dataStart+order[j+1].offset:size)-offset;
      assert.ok(bytes>0&&offset>=dataStart&&offset+bytes<=size);
      operands.push({name:t.name,shape,format,offset,bytes,source,address:identity({sha256:source,offset,bytes})});
    }
  }
  return {parameters,operands};
}
export async function importTrunk(build){
  const spec=interpret(await checkpointHeaders(build));
  const graph=bindQwenText(spec,()=>assert.fail('Unexpected payload read'));
  const {logits,greedy,layout,deferred}=graph;
  return {spec,report:{root:manifest.root,parameters:spec.parameters,operands:identity(spec.operands),
    count:spec.operands.length,layout,deferred,logits:logits.binding,greedy:greedy.binding,
    requirements:identity(greedy.requirements)}};
}
if(import.meta.main){
  const {report}=await importTrunk(process.argv[2]);
  console.log(JSON.stringify(report,null,2));
}
