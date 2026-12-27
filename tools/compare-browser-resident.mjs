// Use independently started Chromium processes. Hold the arithmetic and
// reader fixed, changing only the worker's placement and proof handling.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import reference from '../prism/browser-fold.json' with {type:'json'};
import scores from '../prism/browser-scores.json' with {type:'json'};
import {phases} from './route-phases.mjs';

export const requests=[reference.request];
const order=[[0,'control'],[0,'indexed']];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

export function summarize(builds,trials,results) {
  const applications={};
  for(const [arm,build] of Object.entries(builds)) {
    for(const [file,hash] of Object.entries(reference.shared)){
      if(file!=='esm/index.js'||arm==='control') assert.equal(sha(join(build,file)),hash,file);
    }
    assert.equal(sha(join(build,'esm/wasm/wllama.wasm')),scores.wasmSha256);
    applications[arm]=kappa(readFileSync(join(build,'esm/index.js')));
  }
  assert.notEqual(applications.control,applications.indexed);
  assert.deepEqual(results,scores);
  const record={applications,requests,trials,scores:kappa(Buffer.from(JSON.stringify(results)))};
  verify(record);
  return record;
}

export function verify(record) {
  assert.deepEqual(record.requests,requests);
  assert.equal(record.scores,kappa(Buffer.from(JSON.stringify(scores))));
  const {trials}=record;
  assert.deepEqual(trials.map(t=>[t.index,t.arm]),order);
  for (const t of trials) {
    const {index,metrics:m,costs:c}=t;
    const other=trials.find(p=>p.index===index && p.arm!==t.arm);
    assert.equal(t.host,'browser');
    assert.equal(t.weights,reference.weights);
    assert.deepEqual(t.routed,reference.routed);
    assert.ok(t.text.trim());
    assert.equal(t.text,other.text);
    assert.equal(m.promptTokens,other.metrics.promptTokens);
    assert.equal(m.outputTokens,other.metrics.outputTokens);
    assert.ok(m.totalMs>=m.firstMs && m.firstMs>0 && m.decodeTokensPerSecond>0);
    if(index===0) {
      assert.equal(t.text,reference.text);
      phases(t);
    }
    assert.equal(c.poolPressure,0);
    assert.equal(c.unconfirmed,0);
    assert.ok(c.poolLiveBytes<=c.poolReservedBytes && c.poolReservedBytes<=c.poolCapacityBytes);
    assert.ok(c.transportPeakBytes<=c.transportReservedBytes);
    assert.equal(c.firstReadBytes,c.firstVerifyBytes);
    assert.equal(c.withinVerifyBytes,0);
    assert.equal(c.crossVisitBytes,0);
    assert.equal(c.localBytes,c.firstReadBytes+c.withinReadBytes);
    for(const phase of ['first','within']) {
      for(const unit of ['Bytes','Count']){
        const key=action=>phase+action+unit;
        assert.equal(c[key('Visit')],other.costs[key('Visit')]);
        assert.equal(c[key('Read')],c[key('Install')]);
        assert.equal(c[key('Visit')],c[key('Read')]+c[key('Resident')]);
      }
    }
  }
}

if(import.meta.main) {
  const [control,indexed,out]=process.argv.slice(2),builds={control,indexed};
  mkdirSync(out);
  const trials=order.map(([index,arm])=>{
    const input=join(out,String(index)+'.json');
    writeFileSync(input,JSON.stringify(requests[index]));
    const stdout=execFileSync(process.execPath,['tools/measure-fresh.mjs','browser',builds[arm],input],
      {stdio:['ignore','pipe','inherit']});
    writeFileSync(join(out,index+'-'+arm+'.json'),stdout);
    return {index,arm,...JSON.parse(stdout)};
  });
  const results=JSON.parse(execFileSync(process.execPath,['tools/check-browser-scores.mjs',indexed],
    {stdio:['ignore','pipe','inherit']}));
  console.log(JSON.stringify(summarize(builds,trials,results),null,2));
}
