// Text-only composition. Ownership of verified storage stays at the
// boundary. A reader is scoped to a particular addressed operand.
import {bindSequence} from './architecture.mjs';
import {museDecoder,museTextInput,museReadout} from './decoders.mjs';
import {identity} from './intent.mjs';

export function museOperands(files){
  const operands=[],seen=new Set();
  for(const file of files){
    let cursor=0;
    const tensors=Object.entries(file.tensors).sort((a,b)=>a[1].data_offsets[0]-b[1].data_offsets[0]);
    for(const [name,info] of tensors){
      const [start,end]=info.data_offsets;
      const shape=info.shape.toReversed(),bytes=end-start,offset=file.headerBytes+start;
      if(seen.has(name)||info.dtype!=='BF16'||info.data_offsets.length!==2||start!==cursor||
        !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(end)||
        !shape.every(x=>Number.isSafeInteger(x)&&x>0)||
        bytes!==shape.reduce((n,x)=>n*x,Uint16Array.BYTES_PER_ELEMENT))throw Error('Invalid operand '+name);
      const address=identity({sha256:file.sha256,offset,bytes});
      operands.push(Object.freeze({name,address,bytes,offset,source:file.sha256,sha256:file.sha256,
        shape:Object.freeze(shape),format:info.dtype}));
      seen.add(name);
      cursor=end;
    }
    if(!Number.isSafeInteger(file.size)||file.headerBytes+cursor!==file.size)throw Error('Incomplete source');
  }
  return Object.freeze(operands);
}

export function museSchedule(config,operands,decoder=museDecoder()){
  const t=structuredClone(config),layer=()=>decoder;
  if(t.layer_types.length!==t.num_hidden_layers||t.layer_rope_theta.length!==t.num_hidden_layers)
    throw Error('Incomplete text schedule');
  const prefix='model.language_model.';
  const {hidden_size:h,vocab_size:vocab,num_attention_heads:heads,num_key_value_heads:groups,
    head_dim:d,rms_norm_eps:epsilon,intermediate_size:ff}=t;
  return (read,contraction,laws)=>bindSequence(operands,read,contraction,laws,({bind,defer})=>{
    defer(name=>['model.vision_tower.','model.vision_adapter.','model.vision_projection.']
      .some(base=>name.startsWith(base)));
    bind(museTextInput,{item:1,vocab,h,epsilon},prefix);
    for(const [i,kind] of t.layer_types.entries()){
      if(!['sliding_attention','full_attention'].includes(kind))throw Error('Unknown visibility policy');
      bind(layer,{h,q:heads*d,k:groups*d,heads,groups,ff,d,epsilon,
        postEpsilon:t.post_norm_eps,queryScale:t.qk_scale_factor,
        theta:t.layer_rope_theta[i],window:kind==='sliding_attention'?t.sliding_window:null},
        prefix+'layers.'+i+'.');
    }
    bind(museReadout,{h,vocab,epsilon,multiplier:t.output_multiplier,cap:t.final_logit_softcapping});
    return vocab;
  });
}

export function bindMuseText(archive,...args){
  return museSchedule(archive.config.text_config,museOperands(archive.files))(...args);
}

// The caller discloses the prompt and the termination predicate. Closing
// the iterator leaves the last emitted successor usable for continuation.
export function* generate(step,prompt,complete,prior){
  if(typeof complete!=='function'||!prompt.length)throw Error('Missing generation contract');
  function* inputs(){
    for(const id of prompt){
      if(!Number.isSafeInteger(id)||id<0||id>Uint32Array.of(-1)[0])throw Error('Invalid token');
      yield Uint32Array.of(id);
    }
  }
  let result=step.prefill(inputs(),prior);
  for(;;){
    const {output,successor}=result;
    if(!(output instanceof Uint32Array)||output.length!==1)throw Error('Missing token selection');
    const token=output[0];
    yield {token,successor};
    if(complete(token,successor))return;
    result=step(output,successor);
  }
}
