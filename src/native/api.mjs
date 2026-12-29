import { createServer } from 'node:http';
import { once } from 'node:events';
import { isDeepStrictEqual, promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { StringDecoder } from 'node:string_decoder';
import graph from '../../prism/harness-model.json' with { type: 'json' };
import { address, nativeDecision, modelKappa } from '../prism/admission.mjs';
import { responses } from './responses.mjs';
import { chatContract, declaration, RequestError } from './contracts.mjs';
import { product } from '../prism/qwen.mjs';
import { authority } from './session.mjs';
import { conversations } from '../prism/conversation.mjs';
import { shareDemand } from './demand.mjs';
import { retire } from './handoff.mjs';
import { sequences } from './sequences.mjs';
import { lifecycle } from '../prism/execution.mjs';
import { checkHost } from '../prism/provider.mjs';
import { agentRequest, sequenceGrants } from '../prism/grant.mjs';

const compress = promisify(gzip), expand = promisify(gunzip);
export const target = graph.facets.api.native;
const { routes, host } = target;

export function admit(sdk, action, facts, parent) {
  const op = sdk.begin('prism.native.' + action, parent);
  const decision = nativeDecision(action, facts);
  op.facets(decision);
  op.end(decision.allowed ? 'ok' : 'error');
  if (!decision.allowed) throw Error('Prism refused ' + action + ' (' +
    decision.failures.flatMap(f => f.missing).join(', ') + ')');
}

function respond(res, code, value) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

// Observe SSE in flight without altering the upstream wire format.
export function observeReply(span, capture, onProgress) {
  const decoder = new StringDecoder();
  let rest = '', done = false;
  function line(s) {
    if (s.startsWith(':')) span.ping?.();
    if (!s.startsWith('data:')) return;
    const value = s.slice(5).trim();
    if (done) throw Error('Unexpected data after inference stream');
    if (value === '[DONE]') {
      span.confirm();
      done = true;
    }
    else {
      const item = JSON.parse(value);
      if (capture && item.choices?.[0]?.delta?.content) {
        if (typeof item.choices[0].delta.content !== 'string') throw Error('Invalid agent content');
        capture.visible = true;
      }
      if (item.prompt_progress && onProgress) {
        const {total, cache, processed} = item.prompt_progress;
        if (![total,cache,processed].every(Number.isSafeInteger) ||
            cache < 0 || cache > processed || processed > total) throw Error('Invalid prompt progress');
        onProgress({total, cache, processed});
      }
      span.chunk(item);
    }
  }
  return new Transform({
    transform(data, _, cb) {
      try {
        capture?.push(data);
        rest += decoder.write(data);
        const lines = rest.split('\n');
        rest = lines.pop();
        lines.forEach(line);
        cb(null, data);
      } catch (error) { cb(error); }
    },
    flush(cb) {
      try {
        rest += decoder.end();
        line(rest);
        if (!done) throw Error('Incomplete inference stream');
        cb();
      } catch (error) { cb(error); }
    }
  });
}

// A provider may retain one model window of completed agent work. Aging
// removes entire replay records only. It never truncates a live request.
export function answerHistory(context) {
  const entries = new Map();
  let units = 0;
  return {
    has: input => entries.has(input),
    clear() { entries.clear(); units = 0; },
    get(input) {
      const hit = entries.get(input);
      if (hit) {
        entries.delete(input);
        entries.set(input, hit);
      }
      return hit?.record;
    },
    set(input, record) {
      const {prompt, generated} = record.receipt.usage;
      const cost = prompt + generated;
      if (!Number.isSafeInteger(cost) || cost <= 0 || cost > context) return;
      if (entries.has(input)) throw Error('Duplicate settled answer');
      while (units > context - cost) {
        const [key, oldest] = entries.entries().next().value;
        units -= oldest.cost;
        entries.delete(key);
      }
      entries.set(input, {record, cost});
      units += cost;
    },
  };
}

export function createAPI(backend, facts, sdk) {
  const { info, signal, send, activation, waitIdle, transfer, defaults, store, extend } = backend;
  if (typeof waitIdle !== 'function') throw Error('Missing native idle barrier');
  const provider = graph.facets.desiredState.execution.nativeGraph;
  const providerKappa = checkHost(activation,provider,product.root);
  const pool=sequences(backend,extend);
  // Bind the mathematical input once to the provider. Each demand owns
  // an independent verifier, including while a physical worker is starting.
  // A credential can represent several end users. A narrower declared
  // audience also partitions the slot cache and the encrypted handoff.
  const audience=(body,owner)=>body.safety_identifier==null&&body.user==null&&body.prompt_cache_key==null
    ?owner:address({owner,safety:body.safety_identifier??null,user:body.user??null,partition:body.prompt_cache_key??null});
  const prepare=(body,owner)=>sequenceGrants(product.root,undefined,provider,activation)
    .prepare(body,info.meta.n_ctx,undefined,declaration(body),
      request=>disclose(request,audience(request,owner),resident.get(pool.root)));
  const {fault}=pool;
  // This provider owns the verified output streams for its lifetime.
  // Arbitrary API calls never populate or consume the agent history.
  const answers = answerHistory(info.meta.n_ctx);
  const disclose=conversations(product.root);
  const resident=new WeakMap();
  signal.addEventListener('abort', () => answers.clear(), {once:true});
  function authorize(job,body,op){
    admit(sdk,'generate',{...facts,modelIdentity:true,sequenceAvailable:pool.busy},op);
    const grant=job.admit();
    delete body.max_completion_tokens;
    delete body.n_predict;
    body.max_tokens=grant.maxTokens;
    if(body.stream)body.stream_options={...body.stream_options,include_usage:true};
    return grant.observe(op);
  }
  async function dispatch(state,body,abort,context){
    const {scope,backend:{transfer}}=state;
    // A numerical slot belongs to the authority which populated it.
    // Template and exact token-prefix checks still belong to the worker.
    const previous=resident.get(state);
    const consent=body.cache_prompt!==false;
    // Until this operation settles, an interrupted dispatch might still
    // leave any earlier state in the worker. Do not confer its authority.
    resident.set(state,{});
    // Prior authority gates reads. The new caller's independent consent
    // governs checkpoint creation and successor publication.
    if(previous&&previous.owner!==context.owner){
      if(previous.owner)await transfer?.park();
      await retire(state.backend,sdk);
    }
    abort.throwIfAborted();
    const retain=await transfer?.begin(body,context);
    abort.throwIfAborted();
    scope.step('open');
    scope.step('dispatch');
    return ()=>{
      if(consent)resident.set(state,context);
      retain?.();
    };
  }
  async function execute(body,signal,stream,{job,started,queued}){
    const abort=AbortSignal.any([signal,fault.signal]);
    const context=job.operands;
    const {state,finish,release,publishing}=await pool.acquire(abort,undefined,context);
    let op=sdk.begin('gen_ai.inference'),executing=false;
    try{
      abort.throwIfAborted();
      op.queue?.(queued-started,performance.now()-queued);
      op=authorize(job,body,op);
      const retain=await dispatch(state,body,abort,context);
      executing=true;
      const upstream=await state.backend.send(routes.chat,body,abort,context);
      if(upstream.statusCode!==200){
        const parts=[];
        for await(const chunk of upstream)parts.push(chunk);
        const error=JSON.parse(Buffer.concat(parts)).error;
        throw new RequestError(error.message,null,error.type,upstream.statusCode);
      }
      const observer={
        ping: stream.ping,
        chunk(frame){op.chunk(frame);stream.chunk(frame);},
        confirm(){op.confirm();publishing();stream.confirm();}
      };
      const sink=new Writable({write(_,encoding,cb){
        const ready=stream.flush();
        if(ready)ready.then(()=>cb(),cb);
        else cb();
      }});
      await pipeline(upstream,observeReply(observer,undefined,counts=>pool.progress(state,counts)),sink,{signal:abort});
      executing=false;
      await finish('ok');
      const receipt=op.end();
      if(receipt.outcome==='ok'&&!abort.aborted)retain?.();
    }catch(e){
      const outcome=abort.aborted?'cancelled':'error';
      try{if(executing)await finish(outcome);}finally{op.end(outcome);}
      throw e;
    }finally{await release();}
  }
  const local=req=>[host,'localhost'].includes(req.headers.host?.split(':')[0])&&
    (!req.headers.origin||req.headers.origin==='http://'+req.headers.host);
  const demand=shareDemand(execute,({job,started,queued})=>{
    const op=sdk.begin('prism.demand.join');
    op.operands(job.operands);
    op.queue(queued-started,performance.now()-queued);
    return op;
  });
  function resolve(body,abort,stream,owner){
    const started=performance.now();
    body.return_progress??=true;
    body.stream_options={...body.stream_options,include_usage:true};
    const job=prepare(body,owner);
    return demand(body,abort,stream,owner,{job,started,queued:performance.now(),demand:job.operands.demand});
  }
  const protocol=responses({route:routes.responses,execute:resolve,signal,defaults,store:store??transfer?.store,respond,local});
  const server = createServer({requestTimeout: 0}, async (req, res) => {
    const stop = new AbortController();
    const abort = AbortSignal.any([stop.signal, signal, fault.signal]);
    res.on('close', () => { if (!res.writableFinished) stop.abort(); });
    const method = req.method, path = req.url.split('?')[0];
    const fail = (status, message) => respond(res, status, { error: { message, param:null,
      type:status>=500?'server_error':'invalid_request_error',code:status } });
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return fail(403, 'Local API only');
    const hostname = req.headers.host?.split(':')[0];
    if (![host, 'localhost'].includes(hostname)) return fail(403, 'Unexpected API host');
    if(path===routes.responses||path.startsWith(routes.responses+'/'))return protocol.http(req,res,abort,path);
    if(method==='GET'&&path===routes.models+'/'+info.id)return respond(res,200,info);
    if (method === 'GET' && path === routes.health) {
      return respond(res, fault.signal.aborted ? 503 : 200, { status: fault.signal.aborted ? 'unavailable' : 'ok', model: product.id, modelKappa,
        lifecycleKappa:lifecycle.modelKappa,
        weights: product.root, backend: target.provider, providerKappa, workers:activation.workers,
        context:info.meta.n_ctx, trainedContext:info.meta.n_ctx_train, prediction:activation.prediction,
        ...pool.status() });
    }
    if (method === 'GET' && path === routes.models) return respond(res, 200, { object: 'list', data: [info] });
    if (method === 'GET' && path === routes.metrics) {
      try {
        const upstream = await send(path, null, abort);
        res.writeHead(upstream.statusCode, { 'content-type': upstream.headers['content-type'] });
        await pipeline(upstream, res, { signal: abort });
      } catch { if (!res.headersSent) fail(502, 'Metrics unavailable'); else res.destroy(); }
      return;
    }
    if (method !== 'POST' || path !== routes.chat) return fail(404, 'Unknown endpoint');
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return fail(415, 'Expected JSON');
    let op = sdk.begin('gen_ai.chat');
    let executing = false;
    async function drain(outcome) {
      if(executing){executing=false;await lease.finish(outcome);}
    }
    let lease, status = 400, message = 'Invalid chat request';
    try {
      const parts = [];
      for await (const chunk of req) parts.push(chunk);
      const body = JSON.parse(Buffer.concat(parts).toString());
      if (!body || Array.isArray(body) || typeof body !== 'object') throw Error(message);
      const modelIdentity = body.model === product.id;
      if (!modelIdentity) {
        status = 404;
        message = 'Unknown model';
        admit(sdk, 'generate', { ...facts, modelIdentity, sequenceAvailable: !pool.busy }, op);
      }
      if (body.stream != null && typeof body.stream !== 'boolean') throw Error(message);
      if (body.n != null && body.n !== 1) throw Error(message);
      try{chatContract(body);}catch(error){
        if(error instanceof RequestError){op.end('error');return respond(res,error.status,{error:error.detail});}
        throw error;
      }
      const claim = req.headers['x-prism-input'];
      const agent = claim !== undefined;
      // Bind the wire profile before deriving the input address. Native
      // progress belongs to the live client, never to agent replay.
      if (body.stream && !agent) body.return_progress ??= true;
      if(body.stream&&!agent){
        // One physical demand can serve independent Responses and Chat
        // clients. No HTTP connection owns the shared worker or its abort.
        const id='chatcmpl-'+crypto.randomUUID();
        let pending;
        const send=data=>{
          if(!res.headersSent)res.writeHead(200,{'content-type':'text/event-stream',
            'cache-control':'no-store','x-prism-provider':providerKappa});
          if(!res.write(data)&&!pending){
            pending=once(res,'drain',{signal:abort});
            pending.catch(()=>{});
          }
        };
        // The private terminal marker verifies the upstream stream.
        // Sending it here would let a client detach before the worker
        // joined, cancelling its own otherwise valid continuation.
        let confirmed=false;
        const client={
          ping:()=>send(': keep-alive\n\n'),
          chunk(frame){
            const payload=Object.hasOwn(frame,'id')?{...frame,id}:frame;
            send('data: '+JSON.stringify(payload)+'\n\n');
          },
          confirm(){confirmed=true;},
          flush(){const ready=pending;pending=undefined;return ready;}
        };
        try{
          const resolution=resolve(body,abort,client,authority(req));
          status=502;
          message='Prism inference failed';
          await resolution;
          if(!confirmed)throw Error('Missing terminal evidence');
          if(!res.writableEnded)res.end('data: [DONE]\n\n');
          op.end();
        }catch(error){
          if(error instanceof RequestError&&!res.headersSent){
            op.end('error');
            return respond(res,error.status,{error:error.detail});
          }
          throw error;
        }
        return;
      }
      const preparing=performance.now();
      const job=prepare(body,authority(req));
      const context=job.operands;
      const scoped=agent?context.demand:undefined;
      const queued=performance.now();
      if (agent && (claim !== job.input ||
          !isDeepStrictEqual(body, agentRequest(product.id, body.messages,body.response_format)) ||
          !body.messages.every(m => typeof m.content === 'string' &&
            (m.role === 'system' || m.role === 'user')))) throw Error(message);
      // Check again when a waiting job gets the sequence. An earlier
      // caller may have settled this exact input while the job waited.
      if (!agent || !answers.has(scoped)) {
        lease=await pool.acquire(abort,scoped,context);
      }
      abort.throwIfAborted();
      op.queue?.(queued-preparing,performance.now()-queued);
      const prior = agent && answers.get(scoped);
      if (prior) {
        const {receipt, bytes, type} = prior;
        admit(sdk, 'replay', {...facts, modelIdentity,
          sameInput: receipt.input === job.input && receipt.providerKappa === providerKappa,
          settled: receipt.outcome === 'ok' && receipt.reason === 'stop'}, op);
        const stream = await expand(bytes);
        op.provider(activation);
        op.replay(receipt);
        res.writeHead(200, {'content-type':type, 'cache-control':'no-store',
          'x-prism-provider':providerKappa, 'x-prism-receipt':receipt.kappa});
        res.end(stream);
        op.end();
        return;
      }
      op=authorize(job,body,op);
      status = 502;
      message = 'Prism inference failed';
      const retained=await dispatch(lease.state,body,abort,context);
      executing = true;
      const upstream = await lease.state.backend.send(path, body, abort, context);
      const type = upstream.headers['content-type'];
      if (upstream.statusCode !== 200) {
        res.writeHead(upstream.statusCode, { 'content-type': type });
        await pipeline(upstream, res, { signal: abort });
        await drain('error');
        op.end('error');
        return;
      }
      if (!type?.includes(body.stream ? 'text/event-stream' : 'application/json')) {
        upstream.destroy();
        throw Error('Unexpected response');
      }
      const headers={ 'content-type':type, 'cache-control':'no-store', 'x-prism-provider':providerKappa };
      const capture = agent ? [] : undefined;
      let document;
      if(body.stream){
        res.writeHead(200,headers);
        await pipeline(upstream, observeReply(op,capture,counts=>{
          pool.progress(lease.state,counts);
        }),res,{signal:abort});
      }else{
        // A JSON response has no provisional frames. Do not send headers
        // or expose a proposed tool call before its witness is checked.
        const parts=[];
        for await(const chunk of upstream)parts.push(chunk);
        document=Buffer.concat(parts);
        op.chunk(JSON.parse(document));
        op.confirm();
      }
      await drain('ok');
      const receipt = op.end();
      if(document){res.writeHead(200,headers);res.end(document);}
      if(receipt.outcome==='ok'&&!abort.aborted)retained?.();
      if (capture?.visible && receipt.reason === 'stop' && !abort.aborted) {
        const bytes = await compress(Buffer.concat(capture));
        if (!abort.aborted) answers.set(scoped, {receipt, type, bytes});
      }
    } catch {
      const outcome = abort.aborted ? 'cancelled' : 'error';
      try { await drain(outcome); } catch { status=503; message='Provider idle state unconfirmed'; }
      op.end(outcome);
      if (!res.headersSent && !res.destroyed) fail(status, message);
      else res.destroy();
    } finally {
      await lease?.release();
    }
  });
  server.on('upgrade',protocol.upgrade);
  server.closeSessions=protocol.close;
  server.join=()=>pool.join();
  return server;
}

export async function serve(backend, facts, sdk, port) {
  const { info, buffers, signal } = backend;
  const evidence = { ...facts, providerEvidence: ['model','compute','KV'].every(name => buffers.includes(name)),
    contextIdentity: info.meta?.n_ctx === product.context && info.meta.n_ctx_train === product.context };
  admit(sdk, 'activate', evidence);
  const server = createAPI(backend, evidence, sdk);
  // A service update drains accepted work before systemd starts the new
  // executable. An explicit stop or a provider failure still cancels it.
  let reload=false,bound=false;
  const drain = () => {reload=true;server.close();server.join().then(server.closeSessions);};
  try {
    server.listen(port, host);
    await once(server, 'listening', { signal });
    await backend.transfer?.bind(backend);
    bound=true;
    console.error(product.title + ' ready at http://' + host + ':' + server.address().port + '/v1');
    process.on('SIGUSR2', drain);
    if (!signal.aborted) await once(server, 'close', { signal });
    await server.join();
    await backend.transfer?.close(reload);
  } finally {
    process.off('SIGUSR2', drain);
    server.close();
    server.closeAllConnections();
    if(bound&&signal.aborted)await backend.transfer?.close(false);
  }
}
