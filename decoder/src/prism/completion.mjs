// A raw completion composes an admitted text representation with an
// ordered causal decoder. Each accepted token is fed back exactly once,
// only when the consumer asks for another decision.
import {Blake3,toHex} from '../../node_modules/prism-code/src/blake3.mjs';
import {trace} from '@opentelemetry/api';
import {identity} from './intent.mjs';

// The authorized manifest binds the exact ordered tokens through its
// scope. The last emitted token is not a consumed activation yet.
function history(){
  const hash=new Blake3(),word=new DataView(new ArrayBuffer(Uint32Array.BYTES_PER_ELEMENT));
  let count=0;
  function record(token){
    word.setUint32(0,token,true);
    hash.update(new Uint8Array(word.buffer));
    count++;
  }
  function seal(position){
    if(position!==count-1||!count)throw Error('Invalid continuation boundary');
    return identity({uint32le:toHex(hash.digest()),count});
  }
  function lease(store,position){
    if(typeof store.scope!=='string'||!store.scope)throw Error('Invalid continuation scope');
    const prefix=seal(position);
    const scope=identity({scope:store.scope,prefix});
    const {signal,get,put,flush,capacity}=store;
    return Object.freeze({prefix,scope,signal,get,put,flush,capacity,
      authorize:r=>store.authorize(Object.freeze({...r,scope:store.scope,prefix}))});
  }
  return {record,lease,seal};
}

export function completion(host,vocabulary,telemetry,measure){
  const binding=identity({relation:host.subject,lexicon:vocabulary.binding});
  function* run(text,{signal,stop,observe,resume,retain},live){
    signal.throwIfAborted();
    if(typeof text!=='string'||!text.length||!text.isWellFormed())throw Error('Invalid completion input');
    if(typeof stop!=='function')throw Error('Missing completion contract');
    if(retain&&typeof retain.commit!=='function')throw Error('Missing checkpoint publisher');
    const frontier=live?.frontier;
    if(frontier&&resume)throw Error('Occupied continuation');
    const log=resume||retain||live?history():undefined;
    const cursor=live?live.cursor:host.start(signal);
    function guard(){
      signal.throwIfAborted();
      cursor.signal.throwIfAborted();
    }
    function consume(){
      guard();
      if(live)live.pending=true;
    }
    const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
    function input(id){
      log?.record(id);
      return Uint32Array.of(id);
    }
    function* prompt(){
      for(const id of vocabulary.encode(text)){
        guard();
        observe?.input?.(id);
        yield input(id);
      }
    }
    // Resolve the entire token boundary before reading any saved state.
    // Re-tokenization can join the end of an earlier input with new text.
    const stream=prompt();
    function begin(){
      if(!resume&&!frontier){
        consume();
        return cursor.prefill(stream);
      }
      const {store,pin,prefix}=frontier??resume;
      if(!Number.isSafeInteger(pin.position)||pin.position<0)throw Error('Invalid checkpoint position');
      for(let i=0;i<=pin.position;i++){
        if(stream.next().done)throw Error('Incomplete checkpoint prefix');
      }
      if(log.seal(pin.position)!==prefix)throw Error('Changed checkpoint prefix');
      consume();
      if(frontier){
        restoredCount=pin.position+1;
        restoration={'prism.completion.live_positions':restoredCount};
        return suffix(pin);
      }
      const before=cursor.stats(),start=performance.now();
      const restored=cursor.restore(pin,log.lease(store,pin.position));
      const after=cursor.stats();
      restoredCount=restored.position+1;
      restoration={
        'prism.completion.restored_positions':restoredCount,
        'prism.completion.restore_micros':Math.ceil((performance.now()-start)*1000),
        'prism.completion.restore_bytes':restored.costs.readBytes,
        'prism.completion.restore_products':after.products-before.products,
        'prism.completion.restore_reader_bytes':after.bytes-before.bytes
      };
      return suffix(restored);
    }
    function suffix(restored){
      const first=stream.next();
      if(first.done)return restored;
      return cursor.prefill((function*(){yield first.value;yield* stream;})());
    }
    let previous,restoration,restoredCount=0;
    try{
      for(;;){
        guard();
        const op=telemetry.begin(previous?'prism.completion.advance':'prism.completion.prefill');
        let step;
        try{
          const before=cursor.stats(),base=measure?.();
          const edge=previous?cursor.advance(input(previous.token)):begin();
          const decision=cursor.token();
          if(decision.position!==edge.position)throw Error('Incorrect readout position');
          const {bytes,stop:terminal}=vocabulary.piece(decision.token);
          const finish=terminal||stop(decision,bytes.slice());
          if(typeof finish!=='boolean')throw Error('Invalid completion predicate');
          const value=decoder.decode(terminal?undefined:bytes,{stream:!finish});
          let saved;
          if(finish&&retain){
            const lease=log.lease(retain.store,edge.position);
            const {pin,costs}=cursor.retain(lease);
            saved=Object.freeze({pin,prefix:lease.prefix,written:costs.writtenBytes});
          }
          step=Object.freeze({...decision,hidden:edge.key,text:value,finish,terminal});
          if(observe?.scores)observe.scores(step,cursor.scores());
          guard();
          if(finish&&live){
            cursor.settle();
            const prefix=log.seal(edge.position);
            live.frontier={pin:{position:edge.position,key:edge.key},prefix};
          }
          const stats=cursor.stats(),after=measure?.();
          const volume={};
          if(after){
            for(const key of Object.keys(base)){
              const delta=after[key]-base[key];
              if(!Number.isFinite(delta)||delta<0)throw Error('Invalid provider measurement');
              volume['prism.completion.'+key]=delta;
            }
          }
          trace.getSpan(op.context).setAttributes({
            'prism.completion.binding':binding,
            ...volume,
            ...(!previous&&restoration),
            ...(saved&&{'prism.completion.written_bytes':saved.written}),
            'prism.completion.positions':edge.position-(previous?.position??(restoredCount-1)),
            'prism.completion.products':stats.products-before.products,
            'prism.completion.reader_bytes':stats.bytes-before.bytes,
            'prism.completion.pool_live_bytes':stats.poolLiveBytes,
            'prism.completion.pool_peak_bytes':stats.poolPeakBytes,
            'prism.completion.output_bytes':bytes.byteLength,
            'prism.completion.finished':finish
          });
          if(saved)retain.commit(saved);
          guard();
          op.end();
          if(finish&&live)live.pending=false;
        }catch(error){op.end(signal.aborted||cursor.signal.aborted?'cancelled':'error');throw error;}
        yield step;
        if(step.finish)return;
        previous=step;
      }
    }finally{
      stream.return();
      if(!live||live.pending)cursor.close();
    }
  }
  // The caller owns the live capability. Only its conversation and provider
  // leases keep this frontier alive. No transcript or physical root is kept.
  function conversation(signal){
    const cursor=host.start(signal);
    const live={cursor,pending:false};
    let occupied=false;
    function* generate(text,options){
      if(occupied)throw Error('Occupied conversation');
      cursor.signal.throwIfAborted();
      occupied=true;
      try{yield* run(text,options,live);}
      finally{occupied=false;}
    }
    return Object.freeze({binding,generate,close:()=>cursor.close(),signal:cursor.signal});
  }
  return Object.freeze({binding,generate:(text,options)=>run(text,options),conversation});
}
