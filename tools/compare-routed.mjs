// Exercise only the public API. Every sample starts a fresh sealed binary,
// which verifies its own bundle and checkpoint before it signals readiness.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import prior from '../prism/package-comparison.json' with {type:'json'};

const [control,candidate,output]=process.argv.slice(2);
assert.ok(control && candidate && output);
const paths={control:resolve(control),candidate:resolve(candidate)};
const requests=[prior.request,structuredClone(prior.request)];
requests.at(-1).messages.at(-1).content=
  'Return only a Python expression that sorts records by descending score then ascending name. Each record is a dict. No markdown.';
const result={weights:prior.weights,requests,trials:[]};
const scratch=mkdtempSync(join(tmpdir(),'prism-orders-'));
try {
  const input=join(scratch,'request.json');
  const arms=Object.keys(paths);
  for (const [index,request] of requests.entries()) {
    assert.equal(request.cache_prompt,false);
    assert.ok(request.stream && request.logprobs && request.top_logprobs);
    writeFileSync(input,JSON.stringify(request));
    let expected;
    for (const arm of arms) {
      const path=paths[arm];
      const modelKappa=execFileSync(path,['--version'],{encoding:'utf8'}).trim().split(' ').at(-1);
      assert.equal(modelKappa,arm==='control'?graph.facets.desiredState.execution.schedule.routed.paired.modelKappa:graph.modelKappa);
      const sample=execFileSync(process.execPath,['tools/measure-fresh.mjs','native',path,input],
        {stdio:['ignore','pipe','inherit'],encoding:'utf8'});
      const {weights,metrics,scores,text,executableSha256}=JSON.parse(sample);
      assert.equal(weights,prior.weights);
      assert.ok(text.trim());
      assert.equal(text,scores.map(s=>s.token).join(''));
      const scoreKappa=kappa(Buffer.from(JSON.stringify(scores)));
      const answer={text,scoreKappa,scoredTokens:scores.length};
      if(index===0)assert.equal(scoreKappa,prior.trials[0].scoreKappa);
      expected??=answer;
      assert.deepEqual(answer,expected);
      const trial={index,arm,modelKappa,executableSha256,...answer,metrics};
      result.trials.push(trial);
      console.error(JSON.stringify(trial));
      writeFileSync(output,JSON.stringify(result,null,2)+'\n');
    }
    arms.reverse();
  }
} finally {
  rmSync(scratch,{recursive:true,force:true});
}
