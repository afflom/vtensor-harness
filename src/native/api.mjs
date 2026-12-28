import { createServer } from 'node:http';
import { once } from 'node:events';
import { isDeepStrictEqual, promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { StringDecoder } from 'node:string_decoder';
import graph from '../../prism/harness-model.json' with { type: 'json' };
import { nativeDecision, modelKappa } from '../prism/admission.mjs';
import { responses } from './responses.mjs';
import { chatContract, RequestError } from './contracts.mjs';
import { product } from '../prism/qwen.mjs';
import { providerScope, lifecycle } from '../prism/execution.mjs';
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

// Observe JSON and SSE in flight without altering the upstream wire format.
export function observeReply(streaming, span, capture, onProgress) {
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
        if (streaming) {
          const lines = rest.split('\n');
          rest = lines.pop();
          lines.forEach(line);
        }
        cb(null, data);
      } catch (error) { cb(error); }
    },
    flush(cb) {
      try {
        rest += decoder.end();
        if (streaming) {
          line(rest);
          if (!done) throw Error('Incomplete inference stream');
        } else {
          span.chunk(JSON.parse(rest));
          span.confirm();
        }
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

export function createAPI({ info, signal, send, activation, waitIdle, transfer, defaults, store }, facts, sdk) {
  if (typeof waitIdle !== 'function') throw Error('Missing native idle barrier');
  const provider = graph.facets.desiredState.execution.nativeGraph;
  const providerKappa = checkHost(activation,provider,product.root);
  const reserve = sequenceGrants(product.root,undefined,provider,activation);
  // This provider owns the verified output streams for its lifetime.
  // Arbitrary API calls never populate or consume the agent history.
  const answers = answerHistory(info.meta.n_ctx);
  signal.addEventListener('abort', () => answers.clear(), {once:true});
  // Reserve one full model window at a time. Waiters share no KV state.
  const pending = new Set(), joins = new Set();
  const scope = providerScope();
  scope.step('bind');
  const fault = new AbortController();
  let active = false, progress = null;
  function acquire(signal) {
    signal.throwIfAborted();
    if (!active) {
      active = true;
      return Promise.resolve();
    }
    return new Promise((resolve,reject) => {
      const cancel = () => { pending.delete(wake); reject(signal.reason); };
      const wake = () => { signal.removeEventListener('abort', cancel); resolve(); };
      pending.add(wake);
      signal.addEventListener('abort',cancel,{once:true});
    });
  }
  function release() {
    progress = null;
    const next = pending.values().next().value;
    if (!next) {active = false;for(const done of joins)done();joins.clear();}
    else { pending.delete(next); next(); }
  }
  async function finish(outcome){
    if(outcome==='ok'){scope.step('confirm');scope.step('finish');}
    else scope.step(outcome==='cancelled'?'revoke':'reject');
    try{
      await waitIdle();
      scope.step('idle');
    }catch(error){
      scope.step('invalidate');
      fault.abort(error);
      throw error;
    }
  }
  function authorize(job,body,op){
    admit(sdk,'generate',{...facts,modelIdentity:true,sequenceAvailable:active},op);
    const grant=job.admit();
    delete body.max_completion_tokens;
    delete body.n_predict;
    body.max_tokens=grant.maxTokens;
    if(body.stream)body.stream_options={...body.stream_options,include_usage:true};
    return grant.observe(op);
  }
  async function dispatch(body,abort){
    const retain=await transfer?.begin(body);
    abort.throwIfAborted();
    scope.step('open');
    scope.step('dispatch');
    return retain;
  }
  async function execute(body,signal,stream){
    const abort=AbortSignal.any([signal,fault.signal]);
    body.return_progress=true;
    const started=performance.now();
    const job=reserve.prepare(body,info.meta.n_ctx);
    const queued=performance.now();
    await acquire(abort);
    let op=sdk.begin('gen_ai.responses'),executing=false;
    try{
      abort.throwIfAborted();
      op.queue?.(queued-started,performance.now()-queued);
      op=authorize(job,body,op);
      const retain=await dispatch(body,abort);
      executing=true;
      const upstream=await send(routes.chat,body,abort);
      if(upstream.statusCode!==200){
        const parts=[];
        for await(const chunk of upstream)parts.push(chunk);
        const error=JSON.parse(Buffer.concat(parts)).error;
        throw new RequestError(error.message,null,error.type,upstream.statusCode);
      }
      const observer={
        ping: stream.ping,
        chunk(frame){op.chunk(frame);stream.chunk(frame);},
        confirm(){stream.confirm();op.confirm();}
      };
      const sink=new Writable({write(_,encoding,cb){
        const ready=stream.flush();
        if(ready)ready.then(()=>cb(),cb);
        else cb();
      }});
      await pipeline(upstream,observeReply(true,observer,undefined,counts=>{progress=counts;}),sink,{signal:abort});
      executing=false;
      await finish('ok');
      const receipt=op.end();
      if(receipt.outcome==='ok'&&!abort.aborted)retain?.();
    }catch(e){
      const outcome=abort.aborted?'cancelled':'error';
      try{if(executing)await finish(outcome);}finally{op.end(outcome);}
      throw e;
    }finally{release();}
  }
  const local=req=>[host,'localhost'].includes(req.headers.host?.split(':')[0])&&
    (!req.headers.origin||req.headers.origin==='http://'+req.headers.host);
  const protocol=responses({route:routes.responses,execute,signal,defaults,store:store??transfer?.store,respond,local});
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
        providerState:scope.state, lifecycleKappa:lifecycle.modelKappa,
        weights: product.root, backend: target.provider, providerKappa, workers:activation.workers,
        context:info.meta.n_ctx, trainedContext:info.meta.n_ctx_train, prediction:activation.prediction,
        busy: active, queued: pending.size, progress });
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
      if(executing){executing=false;await finish(outcome);}
    }
    let granted = false, status = 400, message = 'Invalid chat request';
    try {
      const parts = [];
      for await (const chunk of req) parts.push(chunk);
      const body = JSON.parse(Buffer.concat(parts).toString());
      if (!body || Array.isArray(body) || typeof body !== 'object') throw Error(message);
      const modelIdentity = body.model === product.id;
      if (!modelIdentity) {
        status = 404;
        message = 'Unknown model';
        admit(sdk, 'generate', { ...facts, modelIdentity, sequenceAvailable: !active }, op);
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
      const preparing=performance.now();
      const job = reserve.prepare(body, info.meta.n_ctx);
      const queued=performance.now();
      if (agent && (claim !== job.input ||
          !isDeepStrictEqual(body, agentRequest(product.id, body.messages,body.response_format)) ||
          !body.messages.every(m => typeof m.content === 'string' &&
            (m.role === 'system' || m.role === 'user')))) throw Error(message);
      // Check again when a waiting job gets the sequence. An earlier
      // caller may have settled this exact input while the job waited.
      if (!agent || !answers.has(job.input)) {
        await acquire(abort);
        granted = true;
      }
      abort.throwIfAborted();
      op.queue?.(queued-preparing,performance.now()-queued);
      const prior = agent && answers.get(job.input);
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
      const retained=await dispatch(body,abort);
      executing = true;
      const upstream = await send(path, body, abort);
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
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'x-prism-provider': providerKappa });
      const capture = agent ? [] : undefined;
      await pipeline(upstream, observeReply(body.stream, op, capture, counts => {
        progress = counts;
      }), res, { signal: abort });
      await drain('ok');
      const receipt = op.end();
      if(receipt.outcome==='ok'&&!abort.aborted)retained?.();
      if (capture?.visible && receipt.reason === 'stop' && !abort.aborted) {
        const bytes = await compress(Buffer.concat(capture));
        if (!abort.aborted) answers.set(job.input, {receipt, type, bytes});
      }
    } catch {
      const outcome = abort.aborted ? 'cancelled' : 'error';
      try { await drain(outcome); } catch { status=503; message='Provider idle state unconfirmed'; }
      op.end(outcome);
      if (!res.headersSent && !res.destroyed) fail(status, message);
      else res.destroy();
    } finally {
      if (granted) release();
    }
  });
  server.on('upgrade',protocol.upgrade);
  server.closeSessions=protocol.close;
  server.join=()=>active?new Promise(done=>joins.add(done)):Promise.resolve();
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
