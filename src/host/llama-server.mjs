import { projectionStream } from './projections.mjs';
import { isDeepStrictEqual } from 'node:util';
import { teamChannel,shareTeams } from './teams.mjs';
import { capacity,quote,workingSet as measureWorkspace } from './capacity.mjs';
import { unlink } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { nativeHost } from '../prism/provider.mjs';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { contextPolicy } from '../prism/context.mjs';

// No public listener in the inference process. Only the Prism API receives
// user traffic. The host and provider live in a private, verified directory.
export function createLaunch({ runtime, model, alias, workers, socket='inference.sock' }) {
  const bin = join(runtime, 'bin');
  const libraries = join(runtime, 'host-lib');
  for (const dir of [bin, libraries]) {
    if (readdirSync(dir).some(name => /^libggml-cpu.*\.so/.test(name))) {
      throw Error('Expected an isolated vTensor runtime');
    }
  }
  const activation = nativeHost(availableParallelism(),workers ?? capacity().threads);
  const width = String(activation.workers);
  const socketPath = join(runtime, socket);
  return {
    server: join(bin, 'llama-server'), cwd: bin, alias, socketPath, activation,
    env: { LD_LIBRARY_PATH: libraries, GGML_BACKEND_PATH: join(runtime, 'lib/libvtensor_backend.so') },
    args: ['--offline', '--host', socketPath, '--no-ui', '--metrics',
      '--threads', width, '--threads-batch', width,
      '--model', model, '--alias', alias, '--ctx-size', String(contextPolicy.modelContextArgument),
      '--no-context-shift', '--parallel', String(contextPolicy.parallelSequences),
      // Keep the provider's live prefix. A server RAM snapshot duplicates
      // the same KV, index and recurrent state outside the graph quote.
      '--cache-ram', '0', '--no-cache-idle-slots', '--ctx-checkpoints', '0',
      '--gpu-layers', '0', '--fit', 'off', '--no-warmup', '-lv', '4'],
  };
}

// Preserve the worker's exact JSON, including schema declaration order.
// Subtrees already serialized by admission travel as borrowed spans.
export function wireParts(body,context){
  if(!context)return [JSON.stringify(body)];
  const spans=[];
  let prefix='{',separator='';
  for(const [key,value] of Object.entries(body)){
    if(value===undefined)continue;
    prefix+=separator+JSON.stringify(key)+':';
    separator=',';
    if(key==='messages'||(key==='tools'&&Array.isArray(value))){
      prefix+='[';
      let comma='';
      for(const operand of context[key]){
        spans.push(prefix+comma,operand.encoded);
        prefix='';comma=',';
      }
      prefix+=']';
    }else prefix+=JSON.stringify(value);
  }
  spans.push(prefix+'}');
  return spans;
}

export function exchange(socketPath, path, body, signal, context) {
  return new Promise((resolve, reject) => {
    const data = body && wireParts(body,context);
    const length = data?.reduce((size,part)=>size+Buffer.byteLength(part),0);
    const req = request({ socketPath, path, signal, method: data ? 'POST' : 'GET',
      headers: data ? { 'content-type': 'application/json', 'content-length': length } : {},
      agent: false }, resolve);
    req.on('error', reject);
    if(data){
      req.cork();
      for(const part of data)req.write(part);
      req.uncork();
    }
    req.end();
  });
}

async function inspect(socket, path, signal) {
  const res = await exchange(socket, path, undefined, signal);
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  if (res.statusCode !== 200) throw Error('Native ' + path + ' returned HTTP ' + res.statusCode);
  return JSON.parse(Buffer.concat(chunks).toString());
}

// Linux reports per-process totals across the worker's threads. Read only
// on lease boundaries and when a consumer asks for health. Never infer a
// completed token or a contraction from CPU or I/O activity.
export function workerActivity(stat,io){
  // proc_pid_stat fields are ABI positions. Field 2 may contain spaces
  // and parentheses. Field 3 begins immediately after the final delimiter.
  const columns=stat.slice(stat.lastIndexOf(')')+1).trim().split(/\s+/);
  const field=number=>Number(columns[number-3]);
  const bytes=new Map(io.trim().split('\n').map(line=>line.split(/:\s+/)));
  const values={userTicks:field(14),systemTicks:field(15),majorFaults:field(12),
    readBytes:Number(bytes.get('read_bytes')),writtenBytes:Number(bytes.get('write_bytes'))};
  if(!stat.includes(')')||Object.values(values).some(v=>!Number.isSafeInteger(v)||v<0))
    throw Error('Invalid worker activity counters');
  return values;
}

export function activityLease(sample,charge){
  const start=sample();
  let prior=start;
  return ()=>{
    const now=sample(),delta={},total={};
    for(const key of Object.keys(start)){
      const value=now[key];
      if(!Number.isSafeInteger(value)||value<prior[key])throw Error('Worker activity discontinuity');
      delta[key]=value-prior[key];
      total[key]=value-start[key];
    }
    charge(delta);
    prior=now;
    return total;
  };
}

export async function runServer(config, { signal, sdk, onReady }) {
  signal.throwIfAborted();
  const path=config.socketPath+'.cpu';
  const team=await teamChannel(path,config.activation.workers,
    (width,ms)=>sdk.providerTeam(width,ms,config.activation));
  let child;
  try{
    signal.throwIfAborted();
    child = spawn(config.server, config.args, {
      detached:true,cwd:config.cwd,env:{...config.env,PRISM_TEAM_SOCKET:path},stdio:['ignore','ignore','pipe']
    });
  }catch(error){team.close(error);throw error;}
  const stopped = new AbortController();
  const closed = new Promise(resolve => {
    child.once('error', resolve);
    child.once('close', (code, reason) => resolve(Error('vTensor stopped (' + (reason ?? code) + ')')));
  });
  closed.then(error => {team.close(error);stopped.abort(error);});
  const lifetime = AbortSignal.any([signal, stopped.signal]);
  const revoke=()=>team.close(lifetime.reason);
  lifetime.addEventListener('abort',revoke,{once:true});
  if(lifetime.aborted)revoke();
  const evidence = new Set();
  const listening = new EventTarget();
  const graphs = new EventTarget();
  const log = createInterface({ input: child.stderr });
  let started = false, graphBytes=0, minimum;
  function activity(){
    const path='/proc/'+child.pid;
    return activityLease(()=>workerActivity(readFileSync(path+'/stat','utf8'),readFileSync(path+'/io','utf8')),
      delta=>sdk.providerActivity?.(delta,config.activation));
  }
  function workingSet(){
    const sample=measureWorkspace(readFileSync('/proc/'+child.pid+'/smaps','utf8'),graphBytes,minimum);
    sdk.providerMemory?.({workspaceResident:sample.workspace,workspaceSwapped:sample.backing,
      workspaceMapped:sample.mapped,unfulfilled:sample.quote-sample.live},config.activation);
    return sample;
  }
  // Only the private queue can establish that a cancelled operation has
  // joined. Its metrics task is deferred until release. No diagnostic stream
  // or client connection participates in this ownership boundary.
  async function waitIdle() {
    const response = await exchange(config.socketPath, '/metrics?prism=idle', null, lifetime);
    let body = '';
    for await (const chunk of response) body += chunk;
    const counts = [...body.matchAll(/^llamacpp:requests_(processing|deferred) (\d+)$/gm)];
    if (response.statusCode !== 200 || new Set(counts.map(m=>m[1])).size !== 2 ||
        counts.some(m=>Number(m[2]) !== 0))
      throw Error('Missing vTensor idle evidence');
    observeMemory();
  }
  // Sample kernel charges at ownership boundaries. RSS and peak RSS
  // already include resident mapped pages. Do not add graph estimates.
  function observeMemory() {
    if (!sdk.providerMemory) return;
    try {
      const status = readFileSync('/proc/'+child.pid+'/status','utf8');
      const sample = {};
      for (const [,kind,kib] of status.matchAll(/^(VmRSS|VmHWM|RssAnon|RssFile|RssShmem|VmSwap):\s+(\d+) kB$/gm))
        sample[kind] = Number(kib)*1024;
      sdk.providerMemory(sample,config.activation);
    } catch (e) {
      if (e.code !== 'ENOENT') stopped.abort(e);
    }
  }
  const projections = projectionStream();
  log.on('line', line => {
    if (line.startsWith('PRISM_LEAVES ')) {
      try { sdk.providerLeaves(projections(JSON.parse(line.slice('PRISM_LEAVES '.length))),config.activation); }
      catch (error) { stopped.abort(error); child.kill('SIGTERM'); }
      return;
    }
    if (line.startsWith('PRISM_MINIMUM ')) {
      minimum=Number(line.slice('PRISM_MINIMUM '.length));
      if(!Number.isSafeInteger(minimum)||minimum<=0){
        stopped.abort(Error('Invalid minimum graph footprint'));
        child.kill('SIGTERM');
      }
      return;
    }
    if (line.startsWith('PRISM_PLAN ')) {
      const [capacity,graph,scratch,batch] = line.slice('PRISM_PLAN '.length).split(' ').map(Number);
      if (![capacity,graph,scratch,batch].every(n=>Number.isSafeInteger(n)&&n>=0) ||
          graph+scratch>capacity || !batch) {
        stopped.abort(Error('Invalid Prism workspace'));
        child.kill('SIGTERM');
        return;
      }
      graphBytes=graph+scratch;
      sdk.providerMemory?.({capacity,graph},config.activation);
      observeMemory();
      return;
    }
    if (line.startsWith('PRISM_COST ')) {
      try {
        const receipt=JSON.parse(line.slice('PRISM_COST '.length));
        sdk.providerCosts(receipt,config.activation);
        // Reconsider placement on complete graph receipts even when the
        // protocol buffers output or the client requested no progress.
        if(receipt.work)graphs.dispatchEvent(new CustomEvent('complete',{detail:receipt}));
      }
      catch (error) { stopped.abort(error); child.kill('SIGTERM'); }
      return;
    }
    const match = line.match(/\bvTensor\s+(model|compute|KV) buffer size\s*=/);
    if (match) evidence.add(match[1]);
    if (!started && /error|failed|unsupported|buffer size|not supported|vTensor context/i.test(line)) {
      console.error(line);
    }
    if (line.includes('listening on unix://' + config.socketPath)) {
      started = true;
      listening.dispatchEvent(new Event('ready'));
    }
  });
  try {
    const {info,defaults} = await sdk.run('inference.initialize', async op => {
      await once(listening, 'ready', { signal: lifetime });
      if (!['model','compute','KV'].every(name => evidence.has(name))) throw Error('Missing vTensor allocation evidence');
      const health = await inspect(config.socketPath, '/health', lifetime);
      const { data } = await inspect(config.socketPath, '/v1/models', lifetime);
      if (health.status !== 'ok' || data?.length !== 1 || data[0].id !== config.alias) {
        throw Error('Unexpected native inference identity');
      }
      await team.resize(config.activation.workers);
      op.provider(config.activation);
        op.contextSize(data[0].meta.n_ctx_train,data[0].meta);
      const props=await inspect(config.socketPath,'/props',lifetime);
      const caps=props.chat_template_caps;
      const {temperature,top_p,presence_penalty,frequency_penalty}=props.default_generation_settings.params;
      const defaults={temperature,top_p,presence_penalty,frequency_penalty};
      const capabilities={input:['text'],output:['text'],tools:caps.supports_tools&&caps.supports_tool_calls,
        parallel_tool_calls:caps.supports_parallel_tool_calls,reasoning:caps.reasoning_effort_levels,
        structured_outputs:true};
      return {info:{...data[0],capabilities},defaults};
    });
    await onReady({ info, defaults, team, workingSet, graphs, activity, waitIdle, activation:config.activation, signal: lifetime, buffers: [...evidence],
      send: (path, body, requestSignal, context) => exchange(config.socketPath, path, body,
        AbortSignal.any([lifetime, requestSignal]),context) });
    if (stopped.signal.aborted && !signal.aborted) throw stopped.signal.reason;
  } catch (error) {
    if (!signal.aborted) throw stopped.signal.aborted ? stopped.signal.reason : error;
  } finally {
    if (!stopped.signal.aborted) {
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
      await closed;
      clearTimeout(timer);
    }
  }
}

// Concurrent requests borrow the verified runtime and file mappings.
// Each reservation covers startup through child exit, including aborts.
// The registry grants each admitted child its own queue binding. No
// caller can provide a file path or request a slot action.
export function extensions(primary,launch,sdk){
  const held=new Set();
  let serial=0;
  const resources=()=>{
    const host=capacity();
    host.threads=Math.min(host.threads,primary.activation.workers);
    return host;
  };
  const claim=shareTeams(()=>resources().threads);
  function extend(request){
    const entry=quote(resources(),primary.workingSet,held);
    if(!entry)return;
    const config=createLaunch({...launch,workers:primary.activation.workers,socket:'lane-'+(++serial)+'.sock'});
    const transfer=primary.transfer?.attach(config);
    config.env.PRISM_GRAPH_BYTES=String(entry.graph);
    const started=Promise.withResolvers(),done=Promise.withResolvers();
    const boot=new AbortController();
    const cancel=()=>boot.abort(request.reason);
    request.addEventListener('abort',cancel,{once:true});
    held.add(entry);
    const worker=runServer(config,{sdk,signal:AbortSignal.any([primary.signal,boot.signal]),async onReady(child){
      request.removeEventListener('abort',cancel);
      const contract=({info:{id,architecture,meta,capabilities},defaults})=>({id,architecture,meta,capabilities,defaults});
      if(!isDeepStrictEqual(contract(child),contract(primary)))
        throw Error('Incompatible sequence provider');
      await transfer?.bind(child);
      child.transfer=transfer;
      entry.measure=child.workingSet;
      started.resolve(child);
      await done.promise;
    }}).then(()=>started.reject(Error('Worker closed during admission')),error=>started.reject(error));
    return {ready:started.promise,async close(){
      request.removeEventListener('abort',cancel);
      done.resolve();
      await worker;
      held.delete(entry);
      try{await unlink(config.socketPath);}catch(error){if(error.code!=='ENOENT')throw error;}
    }};
  }
  return Object.assign(extend,{claim});
}
