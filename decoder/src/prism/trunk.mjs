// GGUF interpretation for Qwen text. Tensor names stop at this boundary.
// The binding accepts only authenticated readers of immutable source spans.
import {bindSequence} from './architecture.mjs';
import {qwenTextInput,qwenReadout,qwenRecurrentDecoder,qwenAttentionDecoder,
  tokenConditioning} from './decoders.mjs';

function requireThat(ok,reason){if(!ok)throw Error(reason);}
const valid=n=>Number.isSafeInteger(n)&&n>0;
export function attentionParameters(base,attention,pool){
  const {d,heads,groups,idx,idxHeads,top,theta,rotary}=attention;
  requireThat([d,heads,groups,rotary].every(valid)&&theta>0&&rotary<=d&&rotary%2===0&&
    (pool===0||valid(pool)&&[idx,idxHeads,top].every(valid)&&top%pool===0&&rotary<=idx),
    'Invalid attention geometry');
  const group=pool?{idx,idxHeads,idxQ:idx*idxHeads,top,pool}:{};
  return {...base,...group,theta,rotary,d,heads,groups,
    inner:d*heads,qgate:2*d*heads,key:d*groups};
}
export function bindQwenText({parameters:p,operands},read,contraction,laws){
  const {h,streams,lo,epsilon,expert,slot,ff,shared,kernel,heads,groups,d,inner,
    layers,predictions,recurrent,compression,attention,embedding}=p;
  const lengths=[h,streams,lo,expert,slot,ff,shared,kernel,heads,groups,d,inner,layers];
  requireThat(lengths.every(valid)&&slot<=expert&&inner===d*heads&&heads%groups===0&&
    Number.isSafeInteger(predictions)&&predictions>=0&&predictions<layers&&
    recurrent.length===layers&&compression.length===layers&&
    typeof read==='function','Inconsistent text architecture');
  const trunk=layers-predictions;
  return bindSequence(operands,read,contraction,laws,({bind,defer,shape})=>{
    defer(name=>{
      const match=/^blk\.(\d+)\./.exec(name);
      return match&&Number(match[1])>=trunk&&Number(match[1])<layers;
    });
    const vocab=shape('token_embd.weight')?.[1],wide=h*streams;
    requireThat(valid(vocab),'Missing vocabulary');
    bind(qwenTextInput,{h,vocab,streams,item:1});
    const core={h,streams,lo,wide,mean:1/streams,epsilon};
    const base={...core,joined:lo+streams,expert,slot,ff,shared};
    const key=d*groups,channels=2*key+inner;
    const ssm={...base,d,heads,groups,inner,channels,key,kernel,qkvz:channels+inner,
      ba:2*heads};
    const indexed=()=>qwenAttentionDecoder(true),dense=()=>qwenAttentionDecoder(false);
    const conditioning=new Set(embedding.layers);
    requireThat(conditioning.size===embedding.layers.length&&
      embedding.layers.every(i=>Number.isInteger(i)&&i>=0&&i<trunk),'Invalid conditioning schedule');
    const name='per_layer_token_embd.weight',table=shape(name)?.[1];
    for(let i=0;i<trunk;i++){
      const prefix='blk.'+i+'.';
      if(conditioning.has(i)){
        const {ngram,perOrder,feature,kernel,offsets,buckets,multipliers,eos}=embedding;
        const lookups=perOrder*(ngram-1);
        requireThat(ngram>=2&&[ngram,perOrder,feature,kernel].every(valid)&&
          lookups*feature===h&&offsets.length===lookups&&buckets.length===lookups&&
          multipliers.length===ngram&&multipliers.every(valid)&&Number.isSafeInteger(eos)&&eos>=0&&eos<vocab&&
          buckets.every((n,j)=>valid(n)&&Number.isSafeInteger(offsets[j])&&offsets[j]>=0&&
            offsets[j]+n<=table),'Invalid embedding geometry');
        // Referencing a shared table never creates another physical owner.
        bind(tokenConditioning,{h,wide,streams,ngram,perOrder,feature,kernel,offsets,buckets,
          multipliers,eos,lookups,item:1,table,projected:h,epsilon,channels:wide},prefix,{[name]:name});
      }
      const pool=compression[i];
      if(recurrent[i]){
        requireThat(pool===0,'Unexpected recurrent key pooling');
        bind(qwenRecurrentDecoder,ssm,prefix);
      }else{
        bind(pool?indexed:dense,attentionParameters(base,attention,pool),prefix);
      }
    }
    bind(qwenReadout,{...core,vocab});
    return vocab;
  });
}
