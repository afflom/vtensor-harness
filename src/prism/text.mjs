// Text-only composition. Ownership of verified storage stays at the
// boundary. A reader is scoped to a particular addressed operand.
import {compose,bindTransition} from './transition.mjs';
import {museDecoder,museTextInput,museReadout,greedySelection} from './decoders.mjs';
import {identity} from './intent.mjs';

export function bindMuseText(archive,read,contraction){
  const t=archive.config.text_config;
  if(typeof read!=='function'||t.layer_types.length!==t.num_hidden_layers||
     t.layer_rope_theta.length!==t.num_hidden_layers)throw Error('Incomplete text schedule');
  const inventory=new Map();
  for(const file of archive.files)for(const [name,info] of Object.entries(file.tensors)){
    const [start,end]=info.data_offsets;
    const shape=info.shape.toReversed(),bytes=end-start,offset=file.headerBytes+start;
    if(inventory.has(name)||info.dtype!=='BF16'||start<0||offset+bytes>file.size||
       bytes!==shape.reduce((n,x)=>n*x,Uint16Array.BYTES_PER_ELEMENT))throw Error('Invalid operand '+name);
    const address=identity({sha256:file.sha256,offset,bytes});
    const source=Object.freeze({address,sha256:file.sha256,offset,bytes});
    inventory.set(name,{address,bytes,shape,format:info.dtype,extent:read.extent,
      read:(at,n,target)=>read(source,at,n,target)});
  }
  function bind(description,prefix,parameters){
    const weights=new Map(description.program.ports.map(({role})=>[role,inventory.get(prefix+role)]));
    return bindTransition(description,parameters,weights);
  }
  const prefix='model.language_model.';
  const {hidden_size:h,vocab_size:vocab,num_attention_heads:heads,num_key_value_heads:groups,
    head_dim:d,rms_norm_eps:epsilon,intermediate_size:ff}=t;
  const scalar={initial:[null],item:1,vocab};
  const first=bind(museTextInput(),prefix,{...scalar,h,epsilon});
  const decoder=museDecoder().specialize(contraction);
  const layers=t.layer_types.map((kind,i)=>{
    if(!['sliding_attention','full_attention'].includes(kind))throw Error('Unknown visibility policy');
    return bind(decoder,prefix+'layers.'+i+'.',{initial:[null,null],h,q:heads*d,k:groups*d,
      heads,groups,ff,d,epsilon,postEpsilon:t.post_norm_eps,queryScale:t.qk_scale_factor,
      theta:t.layer_rope_theta[i],window:kind==='sliding_attention'?t.sliding_window:null});
  });
  const final=bind(museReadout().specialize(contraction),'',{initial:[null],h,vocab,epsilon,
    multiplier:t.output_multiplier,cap:t.final_logit_softcapping});
  const text=[first,...layers,final];
  const logits=compose(text);
  // Selection is itself a verified operation. Asking for logits never
  // silently imposes a sampling rule on the caller.
  const greedy=compose([...text,bind(greedySelection(),'',scalar)]);
  return Object.freeze({logits,greedy});
}

// The caller discloses the prompt and the termination predicate. Closing
// the iterator leaves the last emitted successor usable for continuation.
export function* generate(step,prompt,complete,prior){
  if(typeof complete!=='function'||!prompt.length)throw Error('Missing generation contract');
  let result;
  for(const id of prompt){
    if(!Number.isSafeInteger(id)||id<0||id>Uint32Array.of(-1)[0])throw Error('Invalid token');
    result=step(Uint32Array.of(id),prior);
    prior=result.successor;
  }
  for(;;){
    const {output,successor}=result;
    if(!(output instanceof Uint32Array)||output.length!==1)throw Error('Missing token selection');
    const token=output[0];
    yield {token,successor};
    if(complete(token,successor))return;
    result=step(output,successor);
  }
}
