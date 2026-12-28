import {randomUUID} from 'node:crypto';
import {RequestError} from './contracts.mjs';

export const id=prefix=>prefix+'_'+randomUUID();
export const now=()=>Math.floor(Date.now()/1000);
export function usage(value,reasoning=0){
  return {input_tokens:value.prompt_tokens,output_tokens:value.completion_tokens,total_tokens:value.total_tokens??value.prompt_tokens+value.completion_tokens,
    input_tokens_details:{cached_tokens:value.prompt_tokens_details?.cached_tokens??0},
    output_tokens_details:{reasoning_tokens:value.completion_tokens_details?.reasoning_tokens??reasoning}};
}
function verify(validate,raw){
  try{
    const value=JSON.parse(raw);
    if(!validate||validate(value))return;
  }catch{}
  throw new RequestError('Generated JSON failed its output contract',null,'invalid_output',502);
}

// One reduction for HTTP, SSE and WebSocket. Serialize an event before mutating
// the next state. Tool indices refer to the worker's call array, not output indices.
export function output(request,contract,defaults,send){
  const r=request;
  const response={id:id('resp'),object:'response',created_at:now(),completed_at:null,status:'in_progress',
    incomplete_details:null,model:r.model,previous_response_id:r.previous_response_id??null,
    instructions:r.instructions??null,output:[],error:null,
    tools:(r.tools??[]).map(t=>t.type==='function'?{description:null,parameters:null,strict:null,...t}:t),
    tool_choice:r.tool_choice??'auto',truncation:'disabled',parallel_tool_calls:r.parallel_tool_calls??true,
    text:r.text??{format:{type:'text'}},top_logprobs:0,
    reasoning:r.reasoning?{effort:null,summary:null,...r.reasoning}:null,usage:null,
    max_output_tokens:r.max_output_tokens??null,max_tool_calls:null,store:r.store??false,background:false,
    service_tier:'default',metadata:r.metadata??{},safety_identifier:r.safety_identifier??null,
    prompt_cache_key:r.prompt_cache_key??null};
  for(const key of ['temperature','top_p','frequency_penalty','presence_penalty'])response[key]=r[key]??defaults[key];
  const calls=new Map(),open=new Map(),wire=new Map();
  let sequence=0,reason,reasoning=0,current;
  function emit(name,fields){
    if(send)send({type:'response.'+name,sequence_number:sequence++,...fields});
  }
  function begin(item){
    const output_index=response.output.push(item)-1;
    const ref={item_id:item.id,output_index};
    open.set(item,ref);
    emit('output_item.added',{output_index,item});
    return ref;
  }
  function done(item,status){
    const ref=open.get(item);
    if(!ref)return;
    if(item.type==='function_call'){
      emit('function_call_arguments.done',{...ref,name:item.name,arguments:item.arguments});
    }else{
      const part=item.content[0];
      emit(part.type+'.done',{...ref,content_index:0,text:part.text,...(item.type==='message'?{logprobs:[]}:{})});
      emit('content_part.done',{...ref,content_index:0,part});
    }
    item.status=status;
    emit('output_item.done',{output_index:ref.output_index,item});
    open.delete(item);
  }
  function append(type,delta){
    if(!delta)return;
    if(current?.type!==type){
      if(current)done(current,'completed');
      const message=type==='message';
      current={type,id:id(message?'msg':'rs'),status:'in_progress',content:[],
        ...(message?{role:'assistant'}:{summary:[]})};
      const ref=begin(current);
      const part=message?{type:'output_text',text:'',logprobs:[],annotations:[]}:{type:'reasoning_text',text:''};
      current.content.push(part);
      emit('content_part.added',{...ref,content_index:0,part});
    }
    const part=current.content[0];
    part.text+=delta;
    emit(part.type+'.delta',{...open.get(current),content_index:0,delta,...(type==='message'?{logprobs:[]}:{})});
  }
  return {response,flush:()=>send?.flush?.(),ping(){
      // Comments alone are invisible to event-based idle observers.
      // A worker heartbeat before the first result is a live status
      // observation. Never synthesize a token or resend partial content.
      if(!response.output.length)emit('in_progress',{response});
      else send?.ping?.();
    },
    start() {emit('created',{response});emit('in_progress',{response});},
    chunk(frame){
      const choice=frame.choices[0];
      if(choice){
        const d=choice.delta;
        if(d.reasoning_content)reasoning++;
        append('reasoning',d.reasoning_content);
        append('message',d.content);
        for(const call of d.tool_calls??[]){
          if(current){done(current,'completed');current=undefined;}
          let item=calls.get(call.index);
          const name=call.function?.name;
          if(!item){
            if(!call.id||!contract.selected.has(name))throw Error('Unbound function call');
            item={type:'function_call',id:id('fc'),call_id:call.id,...contract.names.get(name),arguments:'',status:'in_progress'};
            wire.set(item,name);
            calls.set(call.index,item);
            begin(item);
          }else if((call.id&&call.id!==item.call_id)||(name&&name!==wire.get(item)))throw Error('Changed call');
          const delta=call.function?.arguments;
          if(delta){
            item.arguments+=delta;
            emit('function_call_arguments.delta',{...open.get(item),delta});
          }
        }
        if(choice.finish_reason)reason=choice.finish_reason;
      }
      if(frame.usage)response.usage=usage(frame.usage,reasoning);
    },
    confirm(){
      if(!response.usage||!reason)throw Error('Missing settlement');
      if(reason==='length')return;
      if(!calls.size&&contract.choice==='required')throw Error('Missing required function call');
      if(calls.size>1&&request.parallel_tool_calls===false)throw Error('Unexpected parallel calls');
      for(const item of calls.values())verify(contract.selected.get(wire.get(item)),item.arguments);
      if(!calls.size&&contract.validate)verify(contract.validate,current?.content[0].text);
    },
    get status(){return reason==='length'?'incomplete':'completed';},
    finish(status=this.status,error=null,publish=true){
      for(const item of open.keys())done(item,status==='completed'?status:'incomplete');
      if(status==='incomplete')response.incomplete_details={reason:'max_output_tokens'};
      if(status==='completed')response.completed_at=now();
      response.error=error;
      response.status=status;
      if(publish)emit(status,{response});
      return response;
    },
    publish(){emit(response.status,{response});}
  };
}
