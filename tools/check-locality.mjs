import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import catalog from '../prism/experts.json' with {type:'json'};

// Reconstruct the single-position expert volume independently of the
// transport counters. The rest of that cold gather consists of PLE rows.
export function checkLocality({providers, weights, cold, warm, coding}) {
  assert.equal(catalog.root, weights);
  const {trunk} = providers.browser.prediction;
  const active = catalog.shards.flatMap(s => s.entries)
    .filter(({name}) => Number(/^blk\.(\d+)\./.exec(name)[1]) < trunk);
  const width = cold.expert / active.length;
  assert.ok(Number.isSafeInteger(width) && width > 0);
  const experts = active.reduce((sum, {stride}) => sum + stride * width, 0);
  assert.equal(cold.expertHandles, active.length);
  assert.equal(cold.localBytes, experts);
  assert.equal(cold.localUniqueBytes, experts);
  const rowBytes = (cold.gatheredBytes - experts) / cold.row;
  assert.ok(Number.isSafeInteger(rowBytes) && rowBytes > 0);
  assert.equal(cold.acceptedBytes, cold.row * rowBytes);
  assert.equal(coding.costs.expertHandles, 0);
  assert.equal(coding.costs.acceptedBytes, coding.embeddings.distinctRows * rowBytes);
  for (const charge of [cold, coding.costs]) {
    assert.equal(charge.sourceRuns, charge.localRuns + charge.ringRuns);
    assert.ok(charge.localRuns > 0 && charge.localRuns <= charge.gathers);
    assert.ok(Number.isSafeInteger(charge.leafReads) && charge.leafReads >= charge.localRuns);
    assert.ok(charge.leafReads <= charge.expert);
    assert.ok(Number.isSafeInteger(charge.hashMicros) && charge.hashMicros >= 0 &&
      charge.hashMicros <= charge.localMicros + charge.leafReads);
    assert.ok(charge.localBytes > 0 && charge.localBytes >= charge.localUniqueBytes);
    assert.equal(charge.sourceBytes, charge.localBytes + charge.acceptedBytes);
    assert.ok(charge.sourceBytes <= charge.gatheredBytes);
    assert.equal(charge.unconfirmed, 0);
  }
  for (const field of ['localBytes','localRuns','leafReads','hashMicros','expertHandles','acceptedBytes','sourceBytes']) {
    assert.equal(warm[field], 0);
  }
  // Count aliases across all active expert coordinates, including those
  // never selected in this trace. This is independent of resident hits.
  const digestBytes = Buffer.from(weights.split(':')[1], 'hex').length;
  assert.ok(digestBytes > 0);
  const identities = new Set();
  let coordinates = 0;
  for (const entry of active) {
    const bytes = Buffer.from(entry.leaves, 'base64');
    assert.equal(bytes.length % digestBytes, 0);
    for (let i = 0; i < bytes.length; i += digestBytes) {
      identities.add(bytes.toString('hex', i, i + digestBytes));
      ++coordinates;
    }
  }
  const {costs} = coding;
  return {
    activeTensors:active.length, coordinates, distinctPayloads:identities.size,
    rowBytes, routingBatches:costs.localRuns, expertLeafReads:costs.leafReads,
    verificationMs:costs.hashMicros / 1000, snapshotReads:costs.ringRuns + costs.leafReads, snapshotBytes:costs.sourceBytes,
    workerExpertBytes:costs.localBytes, rereadExpertBytes:costs.localBytes - costs.localUniqueBytes,
    transferredBytes:costs.acceptedBytes, workerExpertMs:costs.localMicros / 1000,
    browserMs:coding.browserMs,
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = JSON.parse(readFileSync(new URL('../prism/verification.json', import.meta.url)));
  console.log(JSON.stringify(checkLocality(report), null, 2));
}
