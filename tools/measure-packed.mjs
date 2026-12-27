// Each sample runs the same complete verification and a fresh private worker.
// Alternating both orders protects against simple monotone drift. Linux file
// cache is shared. Verify the actual loaded library, answer, and score digest.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import baseline from '../prism/resolved-comparison.json' with {type:'json'};
const [base,next,out]=process.argv.slice(2);
const digest=path=>kappa(readFileSync(path));
assert.equal(digest(base),baseline.trials.find(t=>t.experiment==='corrected' && t.arm==='resolved').backend);
assert.equal(digest('tools/measure-resolved.mjs'),baseline.sources['tools/measure-resolved.mjs']);
assert.notEqual(digest(next),digest(base));
// Preserve the sealed driver. Record the restoration event it already
// forwards to OTel, associating it with the following joined graph.
const worker=readFileSync('tools/measure-resolved.mjs','utf8')
  .replaceAll("from '../","from './").replace("from './probe-browser","from './tools/probe-browser")
  .replace('let measure, ranks, begin;', 'let measure, ranks, begin, restoration;')
  .replace('sdk.providerCosts(row,activation);',`sdk.providerCosts(row,activation);
          if(row.restoration!==undefined){
            assert.equal(restoration,undefined);
            restoration=row.restoration;
          }`)
  .replace('work:row.work,ranks});','work:row.work,ranks,restoration}); restoration=undefined;');
const trials=[];
for (const arm of ['reference','packed','packed','reference']) {
  const path=arm==='reference'?base:next;
  const log=execFileSync(process.execPath,['--input-type=module','-',base,path,'resolved'],
    {input:worker,encoding:'utf8',stdio:['pipe','pipe','inherit']});
  const {weights,modelKappa,request,trials:[trial]}=JSON.parse(log);
  assert.equal(modelKappa,baseline.modelKappa);
  assert.equal(weights,baseline.weights);
  assert.deepEqual(request,baseline.request);
  assert.equal(trial.scoreKappa,baseline.scoreKappa);
  assert.equal(trial.backend,digest(path));
  assert.equal(trial.graphs.length,baseline.outputTokens);
  trial.arm=arm;
  trials.push(trial);
  writeFileSync(out,JSON.stringify({weights,modelKappa,request,trials},null,2));
}
