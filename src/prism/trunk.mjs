// GGUF interpretation for Qwen text. Tensor names stop at this boundary.
// The binding accepts only authenticated readers of immutable source spans.
import {identity} from './intent.mjs';
import {bindTransition,compose} from './transition.mjs';
import {qwenTextInput,qwenReadout,qwenRecurrentDecoder,qwenAttentionDecoder,
  tokenConditioning,greedySelection} from './decoders.mjs';

function requireThat(ok,reason){if(!ok)throw Error(reason);}
const valid=n=>Number.isSafeInteger(n)&&n>0;
export function bindQwenText({parameters:p,operands},read,contraction){
  const {h,streams,lo,epsilon,expert,slot,ff,shared,kernel,heads,groups,d,inner,
    layers,predictions,recurrent,compression,attention,embedding}=p;
  const lengths=[h,streams,lo,expert,slot,ff,shared,kernel,heads,groups,d,inner,layers];
  requireThat(lengths.every(valid)&&slot<=expert&&inner===d*heads&&heads%groups===0&&
    Number.isSafeInteger(predictions)&&predictions>=0&&predictions<layers&&
    recurrent.length===layers&&compression.length===layers&&
    typeof read==='function','Inconsistent text architecture');
  const trunk=layers-predictions;
  const inventory=new Map(),deferred=[];
  for(const w of operands){
    requireThat(w.address===identity({sha256:w.source,offset:w.offset,bytes:w.bytes})&&
      !inventory.has(w.name),'Invalid tensor identity');
    const record=Object.freeze({...w,shape:Object.freeze([...w.shape])});
    inventory.set(w.name,record);
  }
  for(const [name] of inventory){
    const match=/^blk\.(\d+)\./.exec(name);
    if(match&&Number(match[1])>=trunk&&Number(match[1])<layers){
      deferred.push(name);
      inventory.delete(name);
    }
  }
  const vocab=inventory.get('token_embd.weight')?.shape[1],wide=h*streams;
  requireThat(valid(vocab),'Missing vocabulary');
  const layout=[],programs=new Map();
  function bind(build,config,prefix='',aliases={}){
    if(!programs.has(build))programs.set(build,build().specialize(contraction));
    const graph=programs.get(build);
    const weights=new Map();
    for(const port of graph.program.ports){
      const name=Object.hasOwn(aliases,port.role)?aliases[port.role]:prefix+port.role;
      const w=inventory.get(name);
      requireThat(w,'Missing tensor '+name);
      inventory.delete(name);
      weights.set(port.role,{...w,read:(at,n,target)=>{
        requireThat(Number.isSafeInteger(at)&&at>=0&&valid(n)&&at+n<=w.bytes,'Invalid tensor span');
        return read(w,at,n,target);
      }});
    }
    const stage=bindTransition(graph,config,weights);
    layout.push({prefix,definition:graph.program.definition,binding:stage.binding,ports:weights.size});
    return stage;
  }
  const single=[null];
  const stages=[bind(qwenTextInput,{h,vocab,streams,item:1,initial:single})];
  const core={h,streams,lo,wide,mean:1/streams,epsilon};
  const base={...core,joined:lo+streams,expert,slot,ff,shared};
  const key=d*groups,channels=2*key+inner;
  const ssm={...base,d,heads,groups,inner,channels,key,kernel,qkvz:channels+inner,
    ba:2*heads,initial:[null,channels*(kernel-1),inner*d]};
  const indexed=()=>qwenAttentionDecoder(true),dense=()=>qwenAttentionDecoder(false);
  const conditioning=new Set(embedding.layers);
  requireThat(conditioning.size===embedding.layers.length&&
    embedding.layers.every(i=>Number.isInteger(i)&&i>=0&&i<trunk),'Invalid conditioning schedule');
  const table=inventory.get('per_layer_token_embd.weight');
  for(let i=0;i<trunk;i++){
    const prefix='blk.'+i+'.';
    if(conditioning.has(i)){
      const {ngram,perOrder,feature,kernel,offsets,buckets,multipliers,eos}=embedding;
      const lookups=perOrder*(ngram-1);
      requireThat(ngram>=2&&[ngram,perOrder,feature,kernel].every(valid)&&
        lookups*feature===h&&offsets.length===lookups&&buckets.length===lookups&&
        multipliers.length===ngram&&multipliers.every(valid)&&Number.isSafeInteger(eos)&&eos>=0&&eos<vocab&&
        buckets.every((n,j)=>valid(n)&&Number.isSafeInteger(offsets[j])&&offsets[j]>=0&&
          offsets[j]+n<=table?.shape[1]),'Invalid embedding geometry');
      // Referencing a shared table never creates another physical owner.
      inventory.set(table.name,table);
      stages.push(bind(tokenConditioning,{h,wide,streams,ngram,perOrder,feature,kernel,offsets,buckets,
        multipliers,eos,lookups,item:1,table:table.shape[1],projected:h,epsilon,channels:wide,
        initial:[null,null,null,(kernel-1)*ngram*wide]},prefix,{'per_layer_token_embd.weight':table.name}));
    }
    const pool=compression[i];
    if(recurrent[i]){
      requireThat(pool===0,'Unexpected recurrent key pooling');
      stages.push(bind(qwenRecurrentDecoder,ssm,prefix));
    }else{
      const {d,heads,groups,idx,idxHeads,top,theta,rotary}=attention;
      requireThat([d,heads,groups,rotary].every(valid)&&theta>0&&rotary<=d&&rotary%2===0&&
        (pool===0||valid(pool)&&[idx,idxHeads,top].every(valid)&&top%pool===0&&rotary<=idx),
        'Invalid attention geometry');
      const group=pool?{idx,idxHeads,idxQ:idx*idxHeads,top,pool}:{};
      stages.push(bind(pool?indexed:dense,{...base,...group,theta,rotary,d,heads,groups,
        inner:d*heads,qgate:2*d*heads,key:d*groups,initial:pool?[null,null,null]:[null,null]},prefix));
    }
  }
  stages.push(bind(qwenReadout,{...core,vocab,initial:single}));
  requireThat(!inventory.size,'Unbound text tensors '+[...inventory.keys()].join(', '));
  const logits=compose(stages),selection=bind(greedySelection,{vocab,item:1,initial:single});
  const greedy=compose([...stages,selection]);
  return {logits,greedy,layout,deferred};
}
