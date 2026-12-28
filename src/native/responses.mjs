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
      prior=connection?.parents.get(previous)??await store.get(owner,previous);
      if(!prior)throw new RequestError('Previous response not found','previous_response_id','previous_response_not_found',404);
    }
    const items=new Map();
    if(Array.isArray(request.input))for(const item of request.input){
      if(item?.type==='compaction')items.set(item,await store.expand(owner,item));
    }
    check(request.model,'model');
    const {body,contract,messages}=lower(request,prior?.messages,item=>items.get(item));
    if(body.tools?.length)body.parallel_tool_calls??=true;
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
        if(connection){
          // Keep the last causal head for each stream. A branch already
          // using that head holds its own reference until it settles.
          const {parents,heads,key}=connection;
          parents.delete(heads.get(key));
          if(response.store)heads.delete(key);
          else {
            heads.set(key,result.id);
            for(const message of next)Object.freeze(message);
            parents.set(result.id,{messages:next});
          }
        }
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
      const owner=authority(req),parents=new Map(),heads=new Map(),queues=new Map(),stop=new AbortController();
      const abort=AbortSignal.any([stop.signal,signal]);
      const close=()=>{stop.abort();ws.terminate();};
      ws.on('error',close);
      ws.on('close',()=>stop.abort());
      function errorEvent(error){
        const {status,detail}=problem(error);
        return {type:'error',status,sequence_number:0,error:detail};
      }
      ws.on('message',(bytes,binary)=>{
        let request,key;
        try{
          check(!binary,'type');
          request=decode(bytes);
          key=request?.stream_id;
          // Responses WebSocket wire grammar. Names do not reserve workers.
          if(key!==undefined&&(typeof key!=='string'||!/^[a-zA-Z0-9_.-]{1,256}$/.test(key)))
            throw new RequestError('Invalid WebSocket stream identifier','stream_id','invalid_stream_id');
        }catch(e){
          if(!abort.aborted)ws.send(JSON.stringify(errorEvent(e)));
          return;
        }
        let written;
        const send=event=>{
          abort.throwIfAborted();
          written=Promise.withResolvers();
          ws.send(JSON.stringify(key===undefined?event:{...event,stream_id:key}),written.resolve);
        };
        send.flush=()=>written?.promise;
        send.ping=()=>ws.ping();
        // Only dependent requests wait for their predecessor. The provider
        // owns physical admission across connections and stream names.
        const previous=queues.get(key)??Promise.resolve();
        const pending=previous.then(async()=>{
          abort.throwIfAborted();
          check(request?.type==='response.create','type');
          check(request.generate==null||request.generate===true,'generate');
          await run(request,owner,abort,send,{key,parents,heads});
        }).catch(e=>{
          if(!abort.aborted)send(errorEvent(e));
        }).finally(()=>{
          if(queues.get(key)===pending)queues.delete(key);
        });
        queues.set(key,pending);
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
        check(request?.stream_id===undefined,'stream_id');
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
