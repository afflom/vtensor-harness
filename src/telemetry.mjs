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
  const traces = new TracerProvider({ resource, spanProcessors });
  const meters = new MeterProvider({ resource, readers });
  const tracer = traces.getTracer(service);
  const meter = meters.getMeter(service);
  const operations = meter.createCounter('vtensor.operations');
  const duration = meter.createHistogram('vtensor.operation.duration', { unit: 's' });
  const bytes = meter.createCounter('vtensor.bytes', { unit: 'By' });
  const tokenBudget = meter.createHistogram('vtensor.compute.admitted_tokens', { unit: '{token}' });
  const firstChunk = meter.createHistogram('gen_ai.client.operation.time_to_first_chunk', { unit: 's' });
  const tokens = meter.createHistogram('gen_ai.client.token.usage', { unit: '{token}' });
  const elapsed = start => (performance.now() - start) / 1000;

  // Pass parents explicitly across promises, workers and streaming callbacks.
  // Only fixed operation names, numeric measurements and outcomes leave this API.
  function begin(name, parent) {
    const started = performance.now();
    const span = tracer.startSpan(name, {}, parent?.context ?? ROOT_CONTEXT);
    const context = trace.setSpan(ROOT_CONTEXT, span);
    const labels = { 'vtensor.operation': name };
    let ended = false;
    let first = true;
    let usage, release;
    function recordStorage({ reads, hits, stalls, sourceBytes, uniqueBytes, duplicateTiles,
      reusedAddressBytes, packedTiles }) {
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
        if (ended || release) throw new Error('Invalid compute grant lifetime');
        release = grant.release;
        tokenBudget.record(grant.units, labels, context);
        span.setAttribute('vtensor.compute.admitted_tokens', grant.units);
      },
      ring(snapshot) {
        if (ended) return;
        this.bytes(snapshot.delivered);
        recordPages(snapshot.paged);
        recordStorage(snapshot);
      },
      chunk(value) {
        if (ended) return;
        if (first) {
          first = false;
          firstChunk.record(elapsed(started), labels, context);
          span.addEvent('first_chunk');
        }
        if (value?.usage) usage = value.usage;
      },
      end(outcome = 'ok') {
        if (ended) return;
        ended = true;
        const delta = release?.();
        if (delta) {
          recordPages(delta);
          recordStorage(delta);
        }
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
    begin, run, exporting: Boolean(endpoint), signals: Object.freeze(['traces', 'metrics']),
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
