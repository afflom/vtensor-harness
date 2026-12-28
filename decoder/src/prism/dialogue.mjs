// A conversation is a scoped stream of complete inputs. The producer
// controls input and output backpressure. The source grants model access,
// the conversation grants a causal history and the request grants work.
export async function* dialogue(model,requests,{signal,stop}){
  signal.throwIfAborted();
  const live=model.conversation(signal);
  try{
    for await(const request of requests){
      signal.throwIfAborted();
      const options={stop,signal};
      if(request.signal)options.signal=AbortSignal.any([signal,request.signal]);
      for(const {text,finish,terminal,position} of live.generate(request.input,options)){
        options.signal.throwIfAborted();
        yield Object.freeze({text,finish,terminal,position});
      }
    }
  }finally{live.close();}
}

// UTF-8 records carry one JSON string each. Newlines inside code are
// escaped by the writer. No incomplete UTF-8 or surrogate substitution.
export async function* prompts(chunks){
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  let tail='';
  function parse(line){
    let input;
    try{input=JSON.parse(line);}catch{throw Error('Invalid JSON prompt');}
    if(typeof input!=='string'||!input.length||!input.isWellFormed())
      throw Error('Expected nonempty Unicode prompt');
    return {input};
  }
  for await(const bytes of chunks){
    const next=decoder.decode(bytes,{stream:true});
    let start=0;
    for(let end=next.indexOf('\n');end>=0;end=next.indexOf('\n',start)){
      yield parse(tail+next.slice(start,end));
      tail='';
      start=end+1;
    }
    tail+=next.slice(start);
  }
  tail+=decoder.decode();
  if(tail.length)yield parse(tail);
}
