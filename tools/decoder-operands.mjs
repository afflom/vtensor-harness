// Materialize a private conformance fixture from published checkpoint
// operands. Hash the exact stream supplying the bytes, including the header.
// No checkpoint data or host paths enter the public evidence.
import {createReadStream,openSync,closeSync,writeSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {checkpointHeaders} from './checkpoint-headers.mjs';
import {filenames} from './probe-browser.mjs';
import {dimension,declaredArchitecture} from '../src/prism/context.mjs';
import manifest from '../prism/qwen.json' with {type:'json'};
import muse from '../prism/muse/headers.json' with {type:'json'};
import {identity} from '../src/prism/intent.mjs';

async function spans(folder,file,expected,entries){
  if(!entries.length)return;
  const hash=createHash('sha256');
  let cursor=0;
  for(const w of entries){
    assert.match(w.role,/^[a-z0-9_.]+$/);
    w.fd=openSync(join(folder,w.role),'w',0o600);
    w.digest=createHash('sha256');
  }
  try{
    for await(const block of createReadStream(file)){
      hash.update(block);
      for(const w of entries){
        const from=Math.max(0,w.offset-cursor);
        const to=Math.min(w.offset+w.bytes-cursor,block.length);
        if(to<=from)continue;
        const part=block.subarray(from,to);
        w.digest.update(part);
        assert.equal(writeSync(w.fd,part),part.length);
      }
      cursor+=block.length;
    }
    assert.equal(cursor,expected.size??expected.bytes);
    assert.equal(hash.digest('hex'),expected.sha256);
    for(const w of entries){
      w.sha256=w.digest.digest('hex');
      w.source=expected.sha256;
      w.address=identity({sha256:w.source,offset:w.offset,bytes:w.bytes});
    }
  }finally{
    for(const w of entries){closeSync(w.fd);delete w.fd;delete w.digest;}
  }
}

export async function extract(build,folder,archive,layer){
  assert.ok(Number.isSafeInteger(layer)&&layer>=0);
  for(const name of ['qwen','muse'])mkdirSync(join(folder,name),{recursive:true});
  const headers=await checkpointHeaders(build);
  const header=headers[0].header;
  const arch=declaredArchitecture(header);
  assert.equal(arch,manifest.architecture);
  const size=key=>dimension(header,arch+'.'+key);
  const epsilon=header.kvs.find(k=>k.key===arch+'.attention.layer_norm_rms_epsilon');
  const eps=Buffer.from(epsilon.raw);
  assert.equal(eps.readUInt32LE(eps.length-8),6);
  const qp='blk.'+layer+'.',mp='model.language_model.layers.'+layer+'.';
  const qwen=[],dense=[];
  for(const [i,{header:{tensors,dataStart},size}] of headers.entries()){
    const order=tensors.slice().sort((a,b)=>a.offset-b.offset),entries=[];
    for(const [j,t] of order.entries())if(t.name.startsWith(qp)){
      const b=Buffer.from(t.raw),at=8+Number(b.readBigUInt64LE()),rank=b.readUInt32LE(at);
      const shape=Array.from({length:rank},(_,i)=>Number(b.readBigUInt64LE(at+4+i*8)));
      const format=b.readUInt32LE(at+4+rank*8);
      const offset=dataStart+t.offset;
      const end=j+1<order.length?dataStart+order[j+1].offset:size;
      entries.push({role:t.name.slice(qp.length),shape,format,offset,bytes:end-offset});
    }
    await spans(join(folder,'qwen'),filenames[i],manifest.shards[i],entries);
    qwen.push(...entries);
  }
  for(const file of muse.files){
    const entries=[];
    for(const [name,{shape,dtype,data_offsets:[start,end]}] of Object.entries(file.tensors)){
      if(name.startsWith(mp))entries.push({role:name.slice(mp.length),shape:shape.toReversed(),format:dtype,
        offset:file.headerBytes+start,bytes:end-start});
    }
    await spans(join(folder,'muse'),join(archive,file.name),file,entries);
    dense.push(...entries);
  }
  const h=size('embedding_length'),streams=size('hyper_connection.count'),lo=size('hyper_connection.low_rank');
  const d=size('ssm.state_size'),heads=size('ssm.time_step_rank'),groups=size('ssm.group_count');
  const kernel=size('ssm.conv_kernel'),inner=size('ssm.inner_size'),key=d*groups,channels=2*key+inner;
  assert.equal(inner,d*heads);
  const rows=name=>qwen.find(w=>w.role===name+'.weight').shape[1];
  const t=muse.config.text_config;
  const result={layer,qwen:{weights:qwen,config:{h,streams,lo,wide:h*streams,joined:lo+streams,mean:1/streams,
    d,heads,groups,inner,channels,key,kernel,qkvz:channels+inner,ba:2*heads,epsilon:eps.readFloatLE(eps.length-4),
    expert:size('expert_count'),slot:size('expert_used_count'),ff:rows('ffn_gate_exps'),shared:rows('ffn_gate_shexp'),
    initial:[null,channels*(kernel-1),inner*d]}},
    muse:{weights:dense,config:{h:t.hidden_size,ff:t.intermediate_size,q:t.num_attention_heads*t.head_dim,
      k:t.num_key_value_heads*t.head_dim,heads:t.num_attention_heads,groups:t.num_key_value_heads,d:t.head_dim,
      epsilon:t.rms_norm_eps,postEpsilon:t.post_norm_eps,queryScale:t.qk_scale_factor,theta:t.layer_rope_theta[layer],
      window:t.layer_types[layer]==='sliding_attention'?t.sliding_window:null,initial:[null,null]}}};
  writeFileSync(join(folder,'operands.json'),JSON.stringify(result,null,2));
}
if(import.meta.main){
  const [build,folder,archive,layer]=process.argv.slice(2);
  await extract(build,folder,archive,Number(layer));
}
