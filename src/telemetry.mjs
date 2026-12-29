import graph from '../prism/harness-model.json' with { type: 'json' };
// Shared by the browser runtime, the native launcher and the streaming harness.
import { ROOT_CONTEXT, SpanStatusCode, trace } from '@opentelemetry/api';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { MeterProvider, MetricReader, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';

class SnapshotReader extends MetricReader {
  async onForceFlush() {}
  async onShutdown() {}
}

function collectorURL(endpoint, signal) {
  const url = new URL(endpoint);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (loopback && url.protocol === 'http:'))) {
    throw new Error('Invalid OTLP endpoint');
  }
  url.pathname = url.pathname.replace(/\/+$/, '') + '/v1/' + signal;
  return url.href;
}

export function createTelemetry({ serviceName, endpoint, historySize } = {}) {
  const service = serviceName || graph.facets.desiredState.identity.name;
  const resource = resourceFromAttributes({ 'service.name': service });
  const limit = Number.isSafeInteger(historySize) && historySize >= 0 ? historySize : 100;
  const spans = [];
  const local = new SnapshotReader();
  const readers = [local];
  const spanProcessors = [{
    onStart() {},
    onEnd(span) {
      if (!limit) return;
      const { traceId, spanId } = span.spanContext();
      spans.push({
        name: span.name, traceId, spanId, parentSpanId: span.parentSpanContext?.spanId,
        started: span.startTime, duration: span.duration, attributes: span.attributes,
        status: span.status.code, events: span.events
      });
      if (spans.length > limit) spans.shift();
    },
    async forceFlush() {},
    async shutdown() {}
  }];
  if (endpoint) {
    const exporter = new OTLPTraceExporter({ url: collectorURL(endpoint, 'traces') });
    spanProcessors.push(new BatchSpanProcessor({ exporter }));
    readers.push(new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({ url: collectorURL(endpoint, 'metrics') })
    }));
  }
  // Only the fixed instrumentation vocabulary can add span attributes.
  // Let the schema bound its size so late lifetime and transport receipts survive.
  const traces = new TracerProvider({ resource, spanProcessors,
    spanLimits: { attributeCountLimit: Number.POSITIVE_INFINITY } });
  const meters = new MeterProvider({ resource, readers });
  const tracer = traces.getTracer(service);
  const meter = meters.getMeter(service);
  const grants=meter.createHistogram('vtensor.provider.team.width',{unit:'{thread}'});
  const resizing=meter.createHistogram('vtensor.provider.team.transition',{unit:'s'});
  function providerTeam(width,ms,activation){
    if(!Number.isSafeInteger(width)||width<1||width>activation.workers||!Number.isFinite(ms)||ms<0)
      throw Error('Invalid provider team receipt');
    const labels={'prism.provider.kappa':activation.providerKappa};
    grants.record(width,labels);
    resizing.record(ms/1000,labels);
  }
  const activityTicks=meter.createCounter('vtensor.worker.cpu',{unit:'{tick}'});
  const activityBytes=meter.createCounter('vtensor.worker.io',{unit:'By'});
  const activityFaults=meter.createCounter('vtensor.worker.major_faults',{unit:'{fault}'});
  function providerActivity(delta,activation){
    const labels={'prism.provider.kappa':activation.providerKappa};
    const {userTicks,systemTicks,majorFaults,readBytes,writtenBytes}=delta;
    if(![userTicks,systemTicks,majorFaults,readBytes,writtenBytes].every(n=>Number.isSafeInteger(n)&&n>=0))
      throw Error('Invalid worker activity receipt');
    activityTicks.add(userTicks,{...labels,'cpu.mode':'user'});
    activityTicks.add(systemTicks,{...labels,'cpu.mode':'system'});
    activityBytes.add(readBytes,{...labels,'io.direction':'read'});
    activityBytes.add(writtenBytes,{...labels,'io.direction':'write'});
    activityFaults.add(majorFaults,labels);
  }
  const footprint = meter.createGauge('vtensor.provider.memory',{unit:'By'});
  function providerMemory(sample,activation) {
    for (const [kind,value] of Object.entries(sample)) {
      if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid provider memory');
      footprint.record(value,{'prism.provider.kappa':activation.providerKappa,'vtensor.memory.kind':kind});
    }
  }
  const projectionCount = meter.createCounter('vtensor.projection.count',{unit:'{event}'});
  const projectionTime = meter.createCounter('vtensor.projection.duration',{unit:'s'});
  const projectionBytes = meter.createCounter('vtensor.projection.volume',{unit:'By'});
  function providerLeaves({counts,spans,volume,memory},activation) {
    const report = (metric,fields,divisor) => {
      for (const [kind,value] of Object.entries(fields))
        metric.add(value/divisor,{'prism.provider.kappa':activation.providerKappa,'prism.projection':kind});
    };
    report(projectionCount,counts,1);
    report(projectionTime,spans,1e9);
    report(projectionBytes,volume,1);
    providerMemory(Object.fromEntries(Object.entries(memory).map(([k,v])=>['projection.'+k,v])),activation);
  }
  const costTime=meter.createCounter('vtensor.provider.duration',{unit:'s'});
  const choices=meter.createCounter('vtensor.provider.decisions',{unit:'{decision}'});
  const phases = new Set(['address','projection','contraction','materialization','synchronization','restoration','reclamation']);
  const decisions = new Set(['compiled','reused','fused','shared','substituted','selections','borrowed','encoded','retained','lanes','quoted']);
  const graphCount=meter.createCounter('vtensor.provider.graphs',{unit:'{graph}'});
  const operatorTime=meter.createCounter('vtensor.provider.operator.duration',{unit:'s'});
  const joinTime=meter.createCounter('vtensor.provider.synchronization.duration',{unit:'s'});
  const quoteTime=meter.createCounter('vtensor.provider.quote.cpu',{unit:'s'});
  function providerCosts({work,quoteCpu,...sample}, activation) {
    const labels={'prism.provider.kappa':activation.providerKappa};
    const valid=value=>Number.isSafeInteger(value) && value>=0;
    for(const [phase,value] of Object.entries(sample)) {
      if(!valid(value)||(!phases.has(phase)&&!decisions.has(phase)))
        throw Error('Invalid vTensor cost sample');
    }
    // Native host lifecycle events are separate from complete graph receipts.
    // Validate both partitions before recording any of the sample.
    if(work!==undefined || quoteCpu!==undefined || 'synchronization' in sample) {
      const {operators,waits}=graph.facets.desiredState.execution.schedule.partition;
      const keys=[...operators,...waits];
      if(!work || !valid(quoteCpu) || !valid(sample.quoted) ||
          !valid(sample.lanes) || !valid(sample.fused) || !valid(sample.shared) ||
          sample.lanes<sample.fused+sample.shared+(sample.substituted??0) || Object.keys(work).length!==keys.length ||
          !keys.every(key=>Object.hasOwn(work,key)&&valid(work[key])) ||
          waits.reduce((sum,key)=>sum+work[key],0)!==sample.synchronization)
        throw Error('Invalid vTensor work partition');
      graphCount.add(1,labels);
      quoteTime.add(quoteCpu/1e9,labels);
      for(const key of operators)
        operatorTime.add(work[key]/1e9,{...labels,'prism.operator':key});
      for(const key of waits)
        joinTime.add(work[key]/1e9,{...labels,'prism.wait':key});
    }
    for(const [phase,value] of Object.entries(sample)){
      if(phases.has(phase)) costTime.add(value/1e9,{...labels,'prism.phase':phase});
      else choices.add(value,{...labels,'prism.plan':phase});
    }
  }
  const operations = meter.createCounter('vtensor.operations');
  const duration = meter.createHistogram('vtensor.operation.duration', { unit: 's' });
  const bytes = meter.createCounter('vtensor.bytes', { unit: 'By' });
  const tokenBudget = meter.createHistogram('vtensor.compute.admitted_tokens', { unit: '{token}' });
  const firstChunk = meter.createHistogram('gen_ai.client.operation.time_to_first_chunk', { unit: 's' });
  const tokens = meter.createHistogram('gen_ai.client.token.usage', { unit: '{token}' });
  const elapsed = start => (performance.now() - start) / 1000;

  // Pass parents explicitly across promises, workers and streaming callbacks.
  // Only operation names, provider identities, numeric measurements and outcomes leave this API.
  function begin(name, parent) {
    const started = performance.now();
    const span = tracer.startSpan(name, {}, parent?.context ?? ROOT_CONTEXT);
    const context = trace.setSpan(ROOT_CONTEXT, span);
    const labels = { 'vtensor.operation': name };
    let ended = false;
    let first = true;
    let usage, reserved = false, firstToken = true, firstText = true;
    function recordStorage(stats) {
      const { reads, hits, stalls, sourceBytes, uniqueBytes, duplicateTiles, reusedAddressBytes, packedTiles } = stats;
      for (const [name, key] of Object.entries({
        'vtensor.graph.capacity_bytes':'graphCapacityBytes','vtensor.graph.buffer_bytes':'graphBytes',
        'vtensor.graph.scratch_bytes':'graphScratchBytes','vtensor.graph.batch':'graphBatch',
        'vtensor.kv.claim_bytes':'kvClaimBytes','vtensor.kv.release_bytes':'kvReleaseBytes',
        'vtensor.kv.file_bytes':'kvFileBytes','vtensor.kv.transition_us':'kvRestoreMicros',
        'vtensor.pool.capacity_bytes':'poolCapacityBytes','vtensor.pool.live_bytes':'poolLiveBytes',
        'vtensor.pool.peak_bytes':'poolPeakBytes','vtensor.pool.retired_bytes':'poolRetiredBytes',
        'vtensor.graph.sampler_bytes':'graphSamplerBytes',
        'vtensor.graph.runtime_excess_bytes':'graphExtraBytes',
        'vtensor.graph.fixed_bytes':'graphFixedBytes','vtensor.graph.output_bytes':'graphOutputBytes',
        'vtensor.runtime.live_bytes':'runtimeBytes','vtensor.runtime.sampled_peak_bytes':'runtimePeakBytes',
        'vtensor.wasm.committed_bytes':'wasmCommittedBytes','vtensor.wasm.tail_bytes':'wasmTailBytes',
        'vtensor.transport.arena_bytes':'arenaBytes','vtensor.verify.workspace_bytes':'verificationBytes',
        'vtensor.transport.reserved_bytes':'transportReservedBytes','vtensor.transport.peak_credit_bytes':'transportPeakBytes',
        'vtensor.pool.reserved_bytes':'poolReservedBytes','vtensor.pool.reserved_peak_bytes':'poolReservedPeakBytes',
        'vtensor.pool.allocations':'poolAllocations','vtensor.pool.reused_extents':'poolReuses',
        'vtensor.pool.planning_us':'poolPlanMicros',
        'vtensor.rank.offers':'rankOffers','vtensor.rank.publications':'rankPublishes',
        'vtensor.rank.incomplete':'rankIncomplete','vtensor.rank.hits':'rankHits',
        'vtensor.rank.unpriced':'rankUnpriced','vtensor.rank.displacement_us':'rankOpportunityMicros',
        'vtensor.rank.avoided_source_bytes':'rankSourceBytesAvoided','vtensor.rank.read_bytes':'rankReads',
        'vtensor.rank.claim_bytes':'rankClaimBytes','vtensor.rank.release_bytes':'rankReleaseBytes',
        'vtensor.rank.planning_us':'rankPlanningMicros',
        'vtensor.rank.restored_us':'rankRestoredMicros','vtensor.rank.restored_bytes':'rankRestoredBytes',
        'vtensor.rank.priced':'rankPriced','vtensor.rank.declined':'rankDeclined',
        'vtensor.rank.displaced_bytes':'rankDisplacedBytes',
        'vtensor.rank.transitions':'observations','vtensor.rank.forecasts':'scored',
        ...Object.fromEntries(['first','within','cross'].flatMap(epoch=>
          ['Visit','Read','Verify','Install','Resident'].flatMap(action=>
            ['Bytes','Count'].map(unit=>[
              'vtensor.expert.'+epoch+'.'+action.toLowerCase()+'_'+unit.toLowerCase(),epoch+action+unit])))),
        'vtensor.pool.placement_pressure':'poolPressure',
        'vtensor.pool.decisions':'poolDecisions','vtensor.kv.hits':'kvHits',
        'vtensor.kv.resident_bytes':'kvResidentBytes', 'vtensor.kv.stored_bytes':'kvStoredBytes',
        'vtensor.kv.reserved_bytes':'kvReservedBytes', 'vtensor.kv.transitions':'kvTransitions',
        'vtensor.kv.read_bytes':'kvReadBytes', 'vtensor.kv.write_bytes':'kvWriteBytes',
        'vtensor.kv.reused_bytes':'kvReusedBytes',
        'vtensor.worker.resident_bytes': 'residentBytes', 'vtensor.worker.hits': 'workerHits',
        'vtensor.transport.confirmed_bytes': 'acceptedBytes', 'vtensor.transport.unconfirmed_views': 'unconfirmed',
        'vtensor.transport.installed_bytes':'installedBytes', 'vtensor.transport.descriptor_bytes':'descriptorBytes',
        'vtensor.transport.logical_bytes': 'gatheredBytes', 'vtensor.transport.gathers': 'gathers',
        'vtensor.transport.forwarded_bytes': 'forwardedBytes',
        'vtensor.worker.leaf_reads': 'leafReads', 'vtensor.worker.verification_us': 'hashMicros',
        'vtensor.worker.local_bytes': 'localBytes', 'vtensor.worker.local_runs': 'localRuns',
        'vtensor.worker.unique_bytes': 'localUniqueBytes', 'vtensor.worker.local_read_us': 'localMicros',
        'vtensor.worker.known_addresses': 'localAddressHits', 'vtensor.worker.expert_handles': 'expertHandles',
        'vtensor.ring.runs': 'ringRuns', 'vtensor.storage.source_runs': 'sourceRuns',
        'vtensor.storage.address_hits': 'addressHits',
        'vtensor.ring.wait_us': 'waitMicros', 'vtensor.storage.identify_us': 'identifyMicros',
        'vtensor.transport.queue_us': 'queueMicros'
      })) if (Number.isSafeInteger(stats[key])) span.setAttribute(name, stats[key]);
      for (const key of ['adaptiveError','pooledError']) if(Number.isFinite(stats[key]))
        span.setAttribute('vtensor.rank.'+key,stats[key]);
      span.setAttributes({ 'vtensor.ring.reads': reads, 'vtensor.ring.hits': hits,
        'vtensor.ring.backpressure': stalls, 'vtensor.storage.source_bytes': sourceBytes,
        'vtensor.ring.packed_tiles': packedTiles, 'vtensor.transport.reused_address_bytes': reusedAddressBytes,
        'vtensor.storage.unique_bytes': uniqueBytes, 'vtensor.storage.duplicate_tiles': duplicateTiles });
    }
    function recordPages(page) {
      if (!page) return;
      span.setAttributes({ 'vtensor.paging.experts': page.expert, 'vtensor.paging.rows': page.row,
        'vtensor.paging.read_bytes': page.bytes });
    }
    return {
      context,
      bytes(count) {
        if (ended || !Number.isSafeInteger(count) || count < 0) return;
        bytes.add(count, labels, context);
        span.setAttribute('vtensor.bytes', count);
      },
      provider({ providerKappa, available, workers, target, prediction }) {
        if (prediction) span.setAttributes({
          'vtensor.nextn.role':prediction.role, 'vtensor.nextn.digest':prediction.digest,
          'vtensor.nextn.tensors':prediction.tensors, 'vtensor.nextn.bytes':prediction.bytes,
          'vtensor.nextn.blocks':prediction.nextn, 'vtensor.trunk.blocks':prediction.trunk
        });
        span.setAttributes({ 'prism.provider.kappa':providerKappa, 'prism.provider.target':target,
          'vtensor.cpu.available':available, 'vtensor.cpu.workers':workers });
      },
      operands({messages,tools,prepared,reused,hashed,resolutionMicros,segments,common,sameTemplate}) {
        if(segments){
          span.setAttributes({'prism.input.common_messages':common,'prism.input.same_template':sameTemplate});
          for(const [kind,part] of Object.entries(segments)){
            span.setAttributes({['prism.input.'+kind+'.bytes']:part.bytes,
              ['prism.input.'+kind+'.shared_bytes']:part.shared});
          }
        }
        span.setAttributes({'prism.input.messages':messages.length,'prism.input.tools':tools.length,
          'prism.input.hashed_bytes':hashed,'prism.input.resolution_us':resolutionMicros,
          'prism.input.prepared_bytes':prepared,'prism.input.shared_bytes':reused});
      },
      queue(preparation,wait) {
        span.setAttributes({'vtensor.protocol.prepare_seconds':preparation/1000,
          'vtensor.protocol.queue_seconds':wait/1000});
      },
      placement(reason,positions) {
        span.setAttributes({'vtensor.continuation.placement':reason,
          'vtensor.continuation.eligible_positions':positions});
      },
      continuation(positions,bytes,forks) {
        if(forks)span.setAttributes({'vtensor.continuation.branches':forks.branches,
          'vtensor.continuation.branch_bytes':forks.branchBytes});
        span.setAttributes({'vtensor.continuation.positions':positions,'vtensor.continuation.bytes':bytes});
      },
      contextSize(declared, info) {
        span.setAttributes({ 'vtensor.context.declared': declared, 'vtensor.context.trained': info.n_ctx_train,
          'vtensor.context.slot': info.n_ctx, 'vtensor.batch.logical': info.n_batch, 'vtensor.batch.physical': info.n_ubatch });
      },
      pages({ indexedBytes, residentBytes, workspaceBytes, tensors }) {
        span.setAttributes({ 'vtensor.paging.indexed_bytes': indexedBytes, 'vtensor.paging.resident_bytes': residentBytes,
          'vtensor.paging.workspace_bytes': workspaceBytes, 'vtensor.paging.tensors': tensors });
      },
      facets({ mask, missingMask, failures, allowed, lanes, substrateKappa }) {
        if (ended) return;
        span.setAttributes({ 'prism.facet.mask': mask, 'prism.facet.missing': missingMask,
          'prism.simd.lanes': lanes, 'prism.simd.kappa': substrateKappa, 'prism.admitted': allowed });
        for (const { facet, missing } of failures) {
          span.addEvent('prism.refused', { 'prism.facet': facet, 'prism.missing': missing });
        }
      },
      cost({ storedBytes, reusedBytes, workerPayloadBytes, projectionWork, reusedProjections }) {
        if (ended) return;
        span.setAttributes({ 'vtensor.storage.written_bytes': storedBytes, 'vtensor.storage.reused_bytes': reusedBytes,
          'vtensor.transport.payload_bytes': workerPayloadBytes, 'vtensor.compute.work': projectionWork,
          'vtensor.compute.reused': reusedProjections });
      },
      grant(grant) {
        if (ended || reserved) throw new Error('Invalid compute grant lifetime');
        reserved = true;
        tokenBudget.record(grant.units, labels, context);
        span.setAttribute('vtensor.compute.admitted_tokens', grant.units);
      },
      transition(event) {
        if (ended || !reserved) throw Error('Unexpected execution event');
        span.addEvent('prism.' + event);
      },
      shared({calls,fulfillment,verificationMicros,avoidedPrefill,avoidedGeneration}) {
        // A logical subscriber has a verification cost but no numerical grant.
        span.setAttributes({'prism.execution.shared':true,'prism.delivery.calls':calls});
        if(fulfillment)span.setAttributes({'prism.answer.scope':fulfillment.scope,
          'prism.answer.state':fulfillment.state,'prism.answer.verification.us':verificationMicros});
        if(avoidedPrefill!==undefined)span.setAttribute('prism.shared.prefill_tokens',avoidedPrefill);
        if(avoidedGeneration!==undefined)span.setAttribute('prism.shared.generated_tokens',avoidedGeneration);
      },
      replay(receipt) {
        if (ended || reserved) throw Error('Unexpected replay');
        span.setAttributes({'prism.execution.reused':true, 'prism.execution.receipt':receipt.kappa,
          'vtensor.compute.prefill_tokens':0, 'gen_ai.usage.output_tokens':0});
      },
      settlement({ outcome, chunks, usage, costs, verification, providerKappa, fulfillment },verificationMicros) {
        if (ended || !reserved) throw Error('Unexpected settlement');
        reserved = false;
        span.setAttributes({ 'prism.execution.outcome': outcome, 'prism.execution.frames': chunks,
          'prism.execution.usage_confirmed': Boolean(usage) });
        if (fulfillment)span.setAttributes({'prism.answer.scope':fulfillment.scope,
          'prism.answer.state':fulfillment.state,'prism.answer.reopened':fulfillment.reopened,
          'prism.answer.verification.us':verificationMicros});
        if (providerKappa && verification?.admission) span.setAttributes({'prism.program.kappa':verification.program,
          'prism.admission.kappa':verification.admission,'prism.capability.guest':verification.guest});
        if (usage) {
          span.setAttribute('vtensor.compute.remaining_tokens', usage.remaining);
          if (usage.cached !== null) span.setAttributes({
            'vtensor.compute.cached_tokens': usage.cached, 'vtensor.compute.prefill_tokens': usage.prefill
          });
        }
        if (costs) {
          recordPages(costs);
          recordStorage(costs);
        }
      },
      ring(snapshot) {
        if (ended) return;
        this.bytes(snapshot.delivered);
        recordPages(snapshot.paged);
        recordStorage(snapshot);
      },
      chunk(value) {
        if (ended) return;
        if (value?.prompt_progress) {
          const {total,cache,processed} = value.prompt_progress;
          span.addEvent('prompt_progress', {
            'vtensor.compute.prompt_positions': total, 'vtensor.compute.cached_tokens': cache,
            'vtensor.compute.processed_positions': processed
          });
        }
        if (first) {
          first = false;
          firstChunk.record(elapsed(started), labels, context);
          span.addEvent('first_chunk');
        }
        const choice = value?.choices?.[0];
        const data = choice?.delta ?? choice?.message;
        if (firstToken && (data?.content || data?.reasoning_content)) {
          firstToken = false;
          span.addEvent('first_generated_content');
          span.setAttribute('vtensor.compute.first_generated_content_seconds', elapsed(started));
        }
        if (firstText && typeof data?.content === 'string' && data.content.trim()) {
          firstText = false;
          span.addEvent('first_visible_content');
          span.setAttribute('vtensor.compute.first_visible_content_seconds', elapsed(started));
        }
        if(value?.timings){
          const {prompt_ms,predicted_ms}=value.timings;
          if(Number.isFinite(prompt_ms)&&Number.isFinite(predicted_ms))span.setAttributes({
            'vtensor.compute.prompt_seconds':prompt_ms/1000,'vtensor.compute.generation_seconds':predicted_ms/1000});
        }
        if (value?.usage) usage = value.usage;
      },
      end(outcome = 'ok') {
        if (ended) return;
        ended = true;
        for (const [kind, count] of [['input', usage?.prompt_tokens], ['output', usage?.completion_tokens]]) {
          if (!Number.isSafeInteger(count) || count < 0) continue;
          tokens.record(count, { 'gen_ai.token.type': kind }, context);
          span.setAttribute('gen_ai.usage.' + kind + '_tokens', count);
        }
        const attributes = { ...labels, 'vtensor.outcome': outcome };
        operations.add(1, attributes, context);
        duration.record(elapsed(started), attributes, context);
        span.setAttribute('vtensor.outcome', outcome);
        if (outcome === 'error') span.setStatus({ code: SpanStatusCode.ERROR });
        span.end();
      }
    };
  }

  async function run(name, task, parent) {
    const op = begin(name, parent);
    try {
      const result = await task(op);
      op.end();
      return result;
    } catch (error) {
      op.end(error?.name === 'AbortError' ? 'cancelled' : 'error');
      throw error;
    }
  }

  return {
    begin, run, providerTeam, providerCosts, providerLeaves, providerMemory, providerActivity, exporting: Boolean(endpoint), signals: Object.freeze(['traces', 'metrics']),
    async snapshot() {
      const { resourceMetrics } = await local.collect();
      return { service, spans: spans.slice(), metrics: resourceMetrics.scopeMetrics.flatMap(s => s.metrics) };
    },
    async flush() { await Promise.allSettled([traces.forceFlush(), meters.forceFlush()]); },
    async shutdown() { await Promise.allSettled([traces.shutdown(), meters.shutdown()]); }
  };
}

let runtime;
export function telemetry(options) {
  if (!runtime) {
    const env = typeof window === 'undefined' ? globalThis.process?.env : null;
    runtime = createTelemetry(options ?? {
      serviceName: env?.OTEL_SERVICE_NAME, endpoint: env?.OTEL_EXPORTER_OTLP_ENDPOINT
    });
  }
  return runtime;
}
