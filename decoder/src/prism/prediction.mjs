// Next-token prediction is an independent consumer of the target
// residual. Its private KV and index successors never advance the target.
import {bindStages} from './architecture.mjs';
import {columnNormalization,normalizedLookup,projection,columnMap} from './columns.mjs';
import {qwenAttentionDecoder,qwenReadout,greedySelection} from './decoders.mjs';
import {bindQwenText,attentionParameters} from './trunk.mjs';
import {compose} from './transition.mjs';
import {identity} from './intent.mjs';

export function bindQwenModel(spec,read,contraction,laws,normalizedAxes){
  const target=bindQwenText(spec,read,contraction,laws);
  const {parameters:p,operands}=spec;
  const {h,streams,lo,epsilon,expert,slot,ff,shared,attention,compression}=p;
  const wide=h*streams,core={h,streams,lo,wide,mean:1/streams,epsilon};
  const base={...core,joined:lo+streams,expert,slot,ff,shared};
  const remaining=new Set(target.deferred);
  const table='token_embd.weight',output='output.weight';
  const sharedRoles=operands.filter(w=>w.name===table||w.name===output);
  const heads=[];
  for(let i=p.layers-p.predictions;i<p.layers;i++){
    // RMS reduces a contiguous leading domain. Both possible extents
    // are inferred from the admitted tensor axes, never the host name.
    const axes=['h','streams'];
    if(!Array.isArray(normalizedAxes)||!normalizedAxes.length||
       !normalizedAxes.every((name,i)=>name===axes[i]))throw Error('Missing prediction normalization domain');
    const normalized=normalizedAxes.reduce((n,name)=>n*core[name],1);
    const prefix='blk.'+i+'.',head=prefix+'nextn.';
    if(p.recurrent[i])throw Error('Missing prediction attention relation');
    const local=operands.filter(w=>remaining.has(w.name)&&w.name.startsWith(prefix));
    const {result,instances}=bindStages([...sharedRoles,...local],read,contraction,laws,({shape,bind})=>{
      const vocab=shape(table)?.[1];
      const token=bind(normalizedLookup,{width:h,rows:vocab,item:1,epsilon},'',
        {table,scale:head+'enorm.weight'});
      const hidden=bind(columnNormalization,
        {width:normalized,columns:wide/normalized,elements:wide,epsilon},'',{scale:head+'hnorm.weight'});
      const width=h+h;
      const project=bind(projection,{width,height:h},'',{matrix:head+'eh_proj.weight'});
      const columns=columnMap([{size:h,broadcast:true},{size:h,broadcast:false}],streams,width,h);
      const decoder=bind(()=>qwenAttentionDecoder(Boolean(compression[i])),
        attentionParameters(base,attention,compression[i]),prefix);
      const readout=bind(qwenReadout,{...core,vocab},'',{
        'output_hc_norm.weight':head+'hc_head_norm.weight',
        'output_hc_down.weight':head+'hc_head_down.weight',
        'output_hc_up.weight':head+'hc_head_up.weight',
        'output.weight':output});
      const selection=bind(greedySelection,{vocab,item:1});
      const greedy=compose([readout.stage,selection.stage]);
      const graphs=Object.freeze([token.stage,hidden.stage,project.stage,decoder.stage,greedy]);
      const binding=identity({sources:[token.stage.binding,hidden.stage.binding],join:columns.binding,
        projection:project.stage.binding,transition:decoder.stage.binding,readout:greedy.binding});
      return {binding,graphs,columns,decoder,readout};
    });
    for(const w of local)remaining.delete(w.name);
    heads.push(Object.freeze({...result,instances,index:i}));
  }
  if(remaining.size)throw Error('Unresolved prediction operands');
  const {hidden,readout}=target.partition;
  const binding=identity({target:target.greedy.binding,predictions:heads.map(h=>h.binding)});
  return Object.freeze({binding,target,hidden,readout,heads:Object.freeze(heads)});
}

// Stateless maps consume no predecessor. Only the causal decoder creates
// history. The output residual is the next input to a chained prediction.
export function openPrediction(head,host,capacity,signal,observe){
  signal.throwIfAborted();
  let map=head.columns.open(capacity);
  const predictions=new WeakMap();
  let residuals=new WeakMap();
  const runs=[];
  let busy=false,closed=false;
  function close(){
    if(closed)return;
    closed=true;
    signal.removeEventListener('abort',close);
    map=undefined;
    residuals=new WeakMap();
    for(const run of runs)run.close();
  }
  signal.addEventListener('abort',close,{once:true});
  try{
    for(const [i,g] of head.graphs.entries())
      runs.push(host.start(g,observe&&((name,x,stage)=>observe(i,name,x,stage)),signal));
  }catch(e){close();throw e;}
  const [token,hidden,project,decode,readout]=runs;
  function apply(run,x){
    const {output,successor}=run(x);
    run.release(successor);
    return output;
  }
  function input(id,residual){
    if(!Number.isSafeInteger(id)||id!==(id>>>0))throw Error('Invalid prediction token');
    const e=apply(token,Uint32Array.of(id)),h=apply(hidden,residual);
    return map([e,h],column=>apply(project,column),joined=>{
      if(observe)observe(2,'columns',joined.slice());
      return joined;
    });
  }
  function exclusive(action){
    if(closed||busy)throw Error('Inactive prediction');
    signal.throwIfAborted();
    busy=true;
    try{return action();}finally{busy=false;}
  }
  // Consume the borrowed column workspace synchronously. The transition
  // executor owns the lookahead and follows only causal dependencies for
  // positions where no draft output was requested.
  function prepare(entries,previous){
    function* columns(){
      for(const {id,residual} of entries){
        signal.throwIfAborted();
        yield input(id,residual);
      }
    }
    return exclusive(()=>{
      const {output,successor}=decode.prefill(columns(),previous);
      residuals.set(successor,output);
      function predict(){
        return exclusive(()=>{
          if(!predictions.has(successor))throw Error('Retired prediction');
          const pending=residuals.get(successor);
          if(pending){
            const [prediction]=apply(readout,pending);
            residuals.delete(successor);
            predictions.set(successor,prediction);
          }
          return predictions.get(successor);
        });
      }
      predictions.set(successor,undefined);
      return Object.freeze({predict,successor});
    });
  }
  function advance(id,residual,previous){
    return exclusive(()=>{
      const {output,successor}=decode(input(id,residual),previous);
      try{
        const [prediction]=apply(readout,output);
        predictions.set(successor,prediction);
        return {prediction,residual:output,successor};
      }catch(e){decode.release(successor);throw e;}
    });
  }
  // The decoder manifest already authenticates the projected residual,
  // KV and pool. Bind the readout and its selected token to that manifest
  // through the scope so they cannot be spliced onto an unrelated head.
  function scoped(lease,prediction){
    const {scope,signal,capacity,get,put,flush,authorize}=lease;
    if(typeof scope!=='string'||!scope||!Number.isSafeInteger(prediction)||prediction!==(prediction>>>0))
      throw Error('Invalid prediction scope');
    const binding=head.binding;
    return Object.freeze({signal,capacity,get,put,flush,
      scope:identity({scope,binding,prediction}),
      authorize:r=>authorize(Object.freeze({...r,scope,binding}))});
  }
  function retain(successor,lease){
    if(closed||busy||predictions.get(successor)===undefined)throw Error('Unbound prediction');
    const prediction=predictions.get(successor);
    const {address,equivalent,costs}=decode.retain(successor,scoped(lease,prediction));
    return {pin:Object.freeze({binding:head.binding,key:successor.key,address,prediction,equivalent}),costs};
  }
  function restore({binding,key,address,prediction,equivalent},lease){
    if(closed||busy||binding!==head.binding)throw Error('Unbound prediction');
    const result=decode.restore(address,scoped(lease,prediction));
    if(result.successor.key!==key||result.equivalent!==equivalent){
      decode.release(result.successor);
      throw Error('Inconsistent prediction lineage');
    }
    predictions.set(result.successor,prediction);
    return {prediction,successor:result.successor,residual:result.output,costs:result.costs};
  }
  function release(successor){
    decode.release(successor);
    predictions.delete(successor);
    residuals.delete(successor);
  }
  return Object.freeze({advance,prepare,close,release,retain,restore});
}
