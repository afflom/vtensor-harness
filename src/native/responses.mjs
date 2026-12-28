import {once} from 'node:events';
import {WebSocketServer} from 'ws';
import {lower,history,RequestError,check} from './contracts.mjs';
import {output,id,now,usage} from './output.mjs';
import {authority,sessions} from './session.mjs';

const missing=()=>new RequestError('Response not found',null,'response_not_found',404);
const problem=e=>e instanceof RequestError?e:new RequestError('Prism inference failed',null,'server_error',500);
const decode=data=>{
  try{return JSON.parse(data.toString());}
  catch{throw new RequestError('Expected JSON');}
};

export function responses({route,execute,signal,defaults,store=sessions(),respond,local}){
  const live=new Map();
  const sockets=new WebSocketServer({noServer:true,maxPayload:0});
  async function run(request,owner,signal,send,connection,compact=false){
    check(request&&typeof request==='object','body');
    const previous=request.previous_response_id;
    let prior;
    if(previous!=null){
      check(typeof previous==='string','previous_response_id');
      if(connection?.last?.response.id===previous){
        prior=connection.last;
        connection.last=undefined;
      }else prior=await store.get(owner,previous);
      if(!prior)throw new RequestError('Previous response not found','previous_response_id','previous_response_not_found',404);
    }
    const items=new Map();
    if(Array.isArray(request.input))for(const item of request.input){
      if(item?.type==='compaction')items.set(item,await store.expand(owner,item));
    }
    check(request.model,'model');
    const {body,contract,messages}=lower(request,prior?.messages,item=>items.get(item));
    body.parallel_tool_calls??=true;
    if(compact){
      const key=id('cmp');
      return {object:'response.compaction',id:id('resp'),created_at:now(),output:[
        {type:'compaction',id:key,encrypted_content:await store.compact(owner,key,messages)}],
        usage:usage({prompt_tokens:0,completion_tokens:0,total_tokens:0})};
    }
    const controller=new AbortController();
    const abort=AbortSignal.any([signal,controller.signal]);
    const stream=output(request,contract,defaults,send);
    const {response}=stream;
    live.set(response.id,{owner,controller,response});
    try{
      stream.start();
      await execute(body,abort,stream,owner);
      abort.throwIfAborted();
      live.delete(response.id);
      const result=stream.finish(stream.status,null,false);
      if(response.store||connection){
        const next=history(response.output,messages);
        if(response.store)await store.put(owner,result,next);
        else connection.last={response:result,messages:next};
      }
      stream.publish();
      return result;
    }catch(error){
      if(controller.signal.aborted)return stream.finish('cancelled');
      const failure=problem(error);
      if(send&&!signal.aborted)return stream.finish('failed',{code:failure.detail.code,message:failure.message});
      throw failure;
    }finally{live.delete(response.id);}
  }
  function upgrade(req,socket,head){
    socket.on('error',()=>socket.destroy());
    if(!local(req)||req.url!==route)return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    sockets.handleUpgrade(req,socket,head,ws=>{
      const owner=authority(req),connection={},stop=new AbortController();
      const abort=AbortSignal.any([stop.signal,signal]);
      const close=()=>{stop.abort();ws.terminate();};
      ws.on('error',close);
      ws.on('close',()=>stop.abort());
      let written;
      const send=event=>{
        abort.throwIfAborted();
        written=Promise.withResolvers();
        ws.send(JSON.stringify(event),written.resolve);
      };
      send.flush=()=>written?.promise;
      send.ping=()=>ws.ping();
      let pending=Promise.resolve();
      ws.on('message',(bytes,binary)=>{
        pending=pending.then(async()=>{
          abort.throwIfAborted();
          check(!binary,'type');
          const request=decode(bytes);
          check(request?.type==='response.create'&&!request.stream,'type');
          await run(request,owner,abort,send,connection);
        }).catch(e=>{
          if(!abort.aborted)send({type:'error',sequence_number:0,error:problem(e).detail});
        });
      });
    });
  }
  function close(){for(const ws of sockets.clients)ws.terminate();}
  signal.addEventListener('abort',close,{once:true});
  async function http(req,res,abort,path){
    const owner=authority(req);
    try{
      if(req.method==='POST'&&(path===route||path===route+'/compact')){
        if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')
          throw new RequestError('Expected JSON',null,'invalid_content_type',415);
        const parts=[];
        for await(const part of req)parts.push(part);
        const request=decode(Buffer.concat(parts));
        const compact=path!==route;
        const send=request?.stream&&!compact?event=>{
          if(!res.headersSent)res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store'});
          res.write('event: '+event.type+'\ndata: '+JSON.stringify(event)+'\n\n');
        }:undefined;
        if(send)send.ping=()=>res.write(':\n\n');
        if(send)send.flush=()=>res.writableNeedDrain?once(res,'drain',{signal:abort}):undefined;
        const result=await run(request,owner,abort,send,undefined,compact);
        if(send)return res.end();
        return respond(res,200,result);
      }
      const [key,action,...more]=path.slice(route.length+1).split('/');
      if(!key||more.length)throw missing();
      const job=live.get(key);
      if(req.method==='POST'&&action==='cancel'&&job?.owner===owner){
        job.controller.abort();
        return respond(res,200,{...job.response,status:'cancelled'});
      }
      if(req.method==='DELETE'&&!action&&await store.delete(owner,key))
        return respond(res,200,{id:key,object:'response.deleted',deleted:true});
      if(req.method==='GET'&&!action){
        const result=job?.owner===owner?job:await store.get(owner,key);
        if(result)return respond(res,200,result.response);
      }
      throw missing();
    }catch(e){
      if(res.headersSent||abort.aborted)return res.destroy();
      const error=problem(e);
      respond(res,error.status,{error:error.detail});
    }
  }
  return {upgrade,http,close};
}
