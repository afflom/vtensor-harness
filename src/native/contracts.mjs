// A tool call is a request for the harness. No API request grants host execution.
import Ajv from 'ajv';
import {obligations} from './obligations.mjs';
const declarations=new WeakMap();
export const declaration=body=>declarations.get(body);
import {product,prepareChat} from '../prism/qwen.mjs';
import {address} from '../prism/admission.mjs';

export class RequestError extends Error {
  constructor(message,param=null,code='invalid_request',status=400){
    super(message);
    this.status=status;
    this.detail={type:status>=500?'server_error':'invalid_request_error',message,code,param};
  }
}
export const check=(ok,param,message='Invalid '+param)=>{
  if(!ok)throw new RequestError(message,param);
};
const object=x=>x!==null && typeof x==='object' && !Array.isArray(x);
const string=x=>typeof x==='string' && x.length>0;
const wireName=({namespace,name})=>namespace==null?name:namespace+'.'+name;
const roles=new Set(['user','system','developer','assistant','tool']);
function text(content,role){
  if(typeof content==='string')return content;
  check(Array.isArray(content),'content');
  return content.map(part=>{
    check(['text','input_text',...(role==='assistant'?['output_text','reasoning_text']:[])].includes(part?.type)
      && typeof part.text==='string','content','Only text is admitted for this checkpoint');
    return part.text;
  }).join('');
}

// Preserve call IDs and the exact argument strings, including whitespace.
// Only consecutive calls in a single assistant turn share a message.
export function history(input,prior=[],expand){
  if(typeof input==='string') input=[{role:'user',content:input}];
  check(Array.isArray(input),'input');
  const messages=prior.slice();
  const calls=new Map();
  function track(message){
    for(const call of message.tool_calls??[]){
      check(string(call.id)&&!calls.has(call.id)&&string(call.function?.name)&&
        typeof call.function.arguments==='string','call_id');
      calls.set(call.id,call.function.name);
    }
    if(message.role==='tool'){
      check(calls.has(message.tool_call_id),'call_id','No matching call for tool output');
      calls.delete(message.tool_call_id);
    }
  }
  for(const m of prior)track(m);
  for(const item of input){
    check(object(item),'input');
    if(item.type==='compaction'){
      check(!!expand,'input');
      for(const m of expand(item)){track(m);messages.push(m);}
      continue;
    }
    let m;
    if(item.type==='function_call'){
      const call={id:item.call_id,type:'function',function:{name:wireName(item),arguments:item.arguments}};
      m={role:'assistant',content:null,tool_calls:[call]};
      track(m);
      const last=messages.at(-1);
      if(last?.role==='assistant'){
        messages[messages.length-1]={...last,tool_calls:[...(last.tool_calls??[]),call]};
      }else messages.push(m);
      continue;
    }else if(item.type==='function_call_output'){
      m={role:'tool',tool_call_id:item.call_id,content:text(item.output,'tool')};
    }else if(item.type==='reasoning'){
      // An opaque reasoning record from a different provider cannot be interpreted.
      check(!item.encrypted_content,'reasoning');
      const reasoning_content=text(item.content??[],'assistant');
      if(!reasoning_content)continue;
      m={role:'assistant',reasoning_content,content:''};
    }else{
      check((!item.type||item.type==='message')&&roles.has(item.role),'role');
      m={role:item.role,content:text(item.content,item.role)};
      const last=messages.at(-1);
      if(m.role==='assistant'&&last?.reasoning_content&&last.content===''&&!last.tool_calls){
        messages[messages.length-1]={...last,content:m.content};
        continue;
      }
    }
    track(m);
    messages.push(m);
  }
  check(messages.length>0,'input');
  return messages;
}

// A weak index has no ownership over a compiled schema. Live conversations
// can share the validator without creating an unbounded permanent registry.
const schemas=new Map();
const released=new FinalizationRegistry(({key,ref})=>{
  if(schemas.get(key)===ref)schemas.delete(key);
});
function validator(schema){
  check(object(schema),'schema');
  try{
    // No network resolver, asynchronous keywords, coercions or mutation of a caller's JSON.
    const key=address(schema);
    const shared=schemas.get(key)?.deref();
    if(shared)return shared;
    const fn=new Ajv({strict:false,ownProperties:true,validateFormats:false}).compile(schema);
    check(!fn.$async,'schema');
    const ref=new WeakRef(fn);
    schemas.set(key,ref);
    released.register(fn,{key,ref});
    return fn;
  }catch{throw new RequestError('Invalid or unresolved JSON Schema','schema');}
}
export function chatContract(body){
  check(Array.isArray(body.messages)&&body.messages.length,'messages');
  for(const m of body.messages){
    check(roles.has(m?.role),'messages');
    if(Array.isArray(m.content))m.content=text(m.content,m.role);
    check(typeof m.content==='string'||(m.role==='assistant'&&Array.isArray(m.tool_calls)),'content');
  }
  for(const k of ['temperature','top_p','presence_penalty','frequency_penalty']){
    if(body[k]!=null)check(Number.isFinite(body[k]),k);
  }
  check(body.top_p==null||(body.top_p>=0&&body.top_p<=1),'top_p');
  check(body.temperature==null||body.temperature>=0,'temperature');
  const selected=new Map();
  let tools=body.tools??[],choice=body.tool_choice??'auto';
  check(Array.isArray(tools),'tools');
  const names=new Set();
  for(const t of tools){
    check(t?.type==='function'&&string(t.function?.name)&&!names.has(t.function.name),'tools');
    names.add(t.function.name);
  }
  if(object(choice)){
    const allowed=choice.type==='allowed_tools'?choice.allowed_tools?.tools:[choice];
    check(Array.isArray(allowed)&&allowed.length,'tool_choice');
    const subset=allowed.map(t=>t?.type==='function'&&t.function?.name);
    check(subset.every(n=>names.has(n)),'tool_choice');
    tools=tools.filter(t=>subset.includes(t.function.name));
    body.tools=tools;
    choice=body.tool_choice=choice.type==='function'?'required':choice.allowed_tools?.mode;
  }
  check(['auto','none','required'].includes(choice)&&(choice!=='required'||tools.length),'tool_choice');
  if(choice!=='none')for(const {function:f} of tools){
    selected.set(f.name,f.parameters==null?null:validator(f.parameters));
  }
  let format=body.response_format,validate;
  if(format?.type==='json_schema')validate=validator(format.json_schema?.schema);
  else check(!format||['text','json_object'].includes(format.type),'response_format');
  if(format?.type==='json_object')validate=validator({type:'object'});
  prepareChat(body);
  const contract={selected,choice,validate};
  contract.obligations=obligations(contract,body);
  // Preserve the streaming JSON-object detector and the local agent's
  // independently reconstructible receipt for that exact contract.
  if(format?.type!=='json_object'||tools.length)
    declarations.set(body,contract.obligations);
  return contract;
}

export function lower(request,prior,expand){
  check(object(request),'body');
  if (request.model!==product.id)throw new RequestError('Unknown model','model','model_not_found',404);
  check(!request.background,'background');
  check(request.max_tool_calls==null,'max_tool_calls');
  check(request.top_logprobs==null||request.top_logprobs===0,'top_logprobs');
  check(request.service_tier==null||['auto','default'].includes(request.service_tier),'service_tier');
  check(request.truncation==null||request.truncation==='disabled','truncation');
  for(const k of ['store','stream','parallel_tool_calls'])check(request[k]==null||typeof request[k]==='boolean',k);
  check(request.metadata==null||object(request.metadata),'metadata');
  check(request.reasoning==null||object(request.reasoning),'reasoning');
  check(request.text==null||object(request.text),'text');
  check(request.instructions==null||typeof request.instructions==='string','instructions');
  check(request.max_output_tokens==null||(Number.isSafeInteger(request.max_output_tokens)&&request.max_output_tokens>0),'max_output_tokens');
  const messages=history(request.input,prior,expand);
  const body={model:product.id,messages:request.instructions==null?messages.slice():
    [{role:'system',content:request.instructions},...messages],stream:true,stream_options:{include_usage:true}};
  for(const field of ['safety_identifier','user','prompt_cache_key']){
    if(request[field]!=null){
      check(typeof request[field]==='string',field);
      body[field]=request[field];
    }
  }
  for(const field of ['temperature','top_p','presence_penalty','frequency_penalty','parallel_tool_calls','seed']){
    if(request[field]!=null)body[field]=request[field];
  }
  if(request.max_output_tokens!=null)body.max_completion_tokens=request.max_output_tokens;
  const effort=request.reasoning?.effort;
  if(effort!=null){
    check(['none','low','high','xhigh'].includes(effort),'reasoning.effort');
    if(effort==='none')body.chat_template_kwargs={enable_thinking:false};
    else body.reasoning_effort=effort;
  }
  const format=request.text?.format;
  if(format?.type==='json_schema'){
    const {type,...json_schema}=format;
    body.response_format={type,json_schema};
  }else if(format)body.response_format=format;
  check(request.tools==null||Array.isArray(request.tools),'tools');
  const names=new Map();
  const tools=(request.tools??[]).flatMap(group=>{
    if(group?.type!=='namespace')return [group];
    check(string(group.name)&&Array.isArray(group.tools)&&group.tools.length,'tools');
    return group.tools.map(f=>({...f,namespace:group.name,
      description:[group.description,f.description].filter(Boolean).join('\n')}));
  }).map(t=>{
    check(t?.type==='function','tools','This provider admits function tools only');
    check(string(t.name),'tools');
    const {type,namespace,...f}=t;
    const name=wireName(t);
    check(!names.has(name),'tools','Ambiguous tool address');
    names.set(name,namespace==null?{name}:{name:t.name,namespace});
    return {type,function:{...f,name}};
  });
  if(tools.length)body.tools=tools;
  const choice=request.tool_choice;
  const asFunction=t=>{
    check(t?.type==='function'&&string(t.name),'tool_choice');
    return {type:t.type,function:{name:wireName(t)}};
  };
  if(choice!=null){
    if(choice.type==='allowed_tools'){
      check(Array.isArray(choice.tools),'tool_choice');
      body.tool_choice={type:choice.type,allowed_tools:{mode:choice.mode,tools:choice.tools.map(asFunction)}};
    }else body.tool_choice=object(choice)?asFunction(choice):choice;
  }
  // Some templates accept just one leading instruction block. Preserve
  // order and every instruction, including successive Codex developer items.
  let head=0;
  while(['developer','system'].includes(body.messages[head]?.role))head++;
  if(head>1)body.messages.splice(0,head,{role:'system',content:body.messages.slice(0,head).map(m=>m.content).join('\n\n')});
  const contract=chatContract(body);
  contract.names=names;
  return {messages,body,contract};
}

// Keep the causal boundary independent of the process and the physical KV layout.
export function prefix(messages,root=product.root){
  for(const message of messages)root=address({parent:root,message});
  return root;
}
