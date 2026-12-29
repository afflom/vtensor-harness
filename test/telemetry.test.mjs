import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createTelemetry } from '../src/telemetry.mjs';

test('prefill, whitespace and reasoning never count as a visible chat answer',async t=>{
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  const op=sdk.begin('gen_ai.chat');
  op.chunk({prompt_progress:{total:1,cache:0,processed:0}});
  op.chunk({choices:[{delta:{reasoning_content:'reasoning'}}]});
  op.chunk({choices:[{delta:{content:'  \n'}}]});
  op.end('cancelled');
  const {spans:[span]}=await sdk.snapshot();
  assert.ok(span.events.some(e=>e.name==='first_generated_content'));
  assert.ok(!span.events.some(e=>e.name==='first_visible_content'));
});

test('local OTel keeps related spans, usage and durations without content or exception details', async t => {
  const otel = createTelemetry({ serviceName: 'test', historySize: 3 });
  t.after(() => otel.shutdown());
  assert.equal(otel.exporting, false);
  const op = otel.begin('gen_ai.chat');
  await otel.run('model.load', child => child.bytes(1024), op);
  op.chunk({ text: 'private prompt' });
  op.chunk({ text: 'private reply', usage: { prompt_tokens: 9, completion_tokens: 4 } });
  op.end();
  op.end('error');
  await assert.rejects(otel.run('cache.import', () => { throw new Error('private file path'); }));
  const report = await otel.snapshot();
  assert.equal(report.spans.length, 3);
  const [load, chat, failure] = report.spans;
  assert.equal(load.parentSpanId, chat.spanId);
  assert.equal(load.traceId, chat.traceId);
  assert.equal(chat.events.length, 1);
  assert.equal(chat.attributes['gen_ai.usage.output_tokens'], 4);
  assert.equal(failure.attributes['vtensor.outcome'], 'error');
  assert.doesNotMatch(JSON.stringify(report), /private/);
  const metric = name => report.metrics.find(m => m.descriptor.name === name);
  assert.equal(metric('vtensor.bytes').dataPoints[0].value, 1024);
  assert.equal(metric('vtensor.operation.duration').dataPoints.length, 3);
  assert.equal(metric('gen_ai.client.token.usage').dataPoints.length, 2);
  await assert.rejects(otel.run('model.download', () => { throw new DOMException('stop', 'AbortError'); }));
  const after = await otel.snapshot();
  assert.equal(after.spans.length, 3);
  assert.equal(after.spans.at(-1).attributes['vtensor.outcome'], 'cancelled');
});

test('opt-in OTLP sends real traces and metrics to a loopback collector', async t => {
  const payloads = new Map();
  const collector = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    payloads.set(req.url, JSON.parse(body));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  await new Promise((resolve, reject) => collector.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => collector.close());
  const otel = createTelemetry({ endpoint: 'http://127.0.0.1:' + collector.address().port + '/otlp/' });
  t.after(() => otel.shutdown());
  await otel.run('model.download', op => op.bytes(256));
  await otel.flush();
  assert.ok(payloads.get('/otlp/v1/traces')?.resourceSpans.length);
  assert.ok(payloads.get('/otlp/v1/metrics')?.resourceMetrics.length);
  assert.match(JSON.stringify(payloads.get('/otlp/v1/metrics')), /vtensor.bytes/);
});

test('remote plain HTTP endpoints and URL credentials are rejected', () => {
  for (const endpoint of ['http://example.org', 'https://fake:fake@example.org', 'https://example.org/?key=example']) {
    assert.throws(() => createTelemetry({ endpoint }), /Invalid OTLP/);
  }
});

test('model probes and generation report separate page charges, including cancellation', async t => {
  const otel = createTelemetry({ serviceName: 'paging' });
  t.after(() => otel.shutdown());
  const initialization = { expert: 30, row: 2, bytes: 1321024 };
  const generation = { expert: 255, row: 12, bytes: 11228544 };
  await otel.run('model.load', op => op.ring({
    delivered: 10818880, reads: 33, hits: 10, stalls: 0, sourceBytes: 4493536,
    uniqueBytes: 4493536, duplicateTiles: 0, paged: initialization
  }));
  const chat = otel.begin('gen_ai.chat');
  chat.grant({ units: 8 });
  chat.settlement({ outcome:'cancelled', events:['admit','cancelReserved'], chunks:0, costs:{...generation,
    firstVerifyBytes:1500,withinResidentCount:7,crossReadBytes:600,poolPlanMicros:33,
    installedBytes:2100, descriptorBytes:1068, poolPressure:2, poolLiveBytes:4300,
    kvResidentBytes:2200, kvReleaseBytes:1024, kvClaimBytes:3224,
    sourceRuns:13, ringRuns:3, localRuns:10, leafReads:15, hashMicros:42, acceptedBytes:240, localBytes:2100, expertHandles:5} });
  chat.end('cancelled');
  chat.end();
  const { spans } = await otel.snapshot();
  assert.deepEqual(spans.map(({ attributes: a }) => ({
    expert: a['vtensor.paging.experts'], row: a['vtensor.paging.rows'], bytes: a['vtensor.paging.read_bytes']
  })), [initialization, generation]);
  const {attributes} = spans.at(-1);
  assert.equal(attributes['vtensor.storage.source_runs'],13);
  assert.equal(attributes['vtensor.ring.runs'],3);
  assert.equal(attributes['vtensor.worker.local_runs'],10);
  assert.equal(attributes['vtensor.worker.leaf_reads'],15);
  assert.equal(attributes['vtensor.worker.verification_us'],42);
  assert.equal(attributes['vtensor.worker.local_bytes'],2100);
  assert.equal(attributes['vtensor.worker.expert_handles'],5);
  assert.equal(attributes['vtensor.transport.confirmed_bytes'],240);
  assert.equal(attributes['vtensor.transport.installed_bytes'],2100);
  assert.equal(attributes['vtensor.transport.descriptor_bytes'],1068);
  assert.equal(attributes['vtensor.pool.placement_pressure'],2);
  assert.equal(attributes['vtensor.pool.live_bytes'],4300);
  assert.equal(attributes['vtensor.expert.first.verify_bytes'],1500);
  assert.equal(attributes['vtensor.expert.within.resident_count'],7);
  assert.equal(attributes['vtensor.expert.cross.read_bytes'],600);
  assert.equal(attributes['vtensor.pool.planning_us'],33);
  assert.equal(attributes['vtensor.kv.resident_bytes'],2200);
  assert.equal(attributes['vtensor.kv.claim_bytes']-attributes['vtensor.kv.release_bytes'],2200);
});

test('worker activity uses separate kernel counters and never credits evaluated positions',async t=>{
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  const delta={userTicks:17,systemTicks:5,majorFaults:3,readBytes:144,writtenBytes:42};
  const host={providerKappa:'fixture'};
  sdk.providerActivity(delta,host);
  assert.throws(()=>sdk.providerActivity({...delta,userTicks:-1},host));
  const {metrics}=await sdk.snapshot();
  const points=name=>metrics.find(m=>m.descriptor.name===name).dataPoints.map(p=>p.value).sort((a,b)=>a-b);
  assert.deepEqual(points('vtensor.worker.cpu'),[5,17]);
  assert.deepEqual(points('vtensor.worker.io'),[42,144]);
  assert.deepEqual(points('vtensor.worker.major_faults'),[3]);
  assert.ok(!metrics.some(m=>m.descriptor.name==='gen_ai.client.token.usage'));
});
