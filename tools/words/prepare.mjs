// Apply the numerical refinement to an independently materialized application.
// The original release's measured sources and receipts stay immutable.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {patchSet} from '../release-contract.mjs';
import application from '../../prism/harness-model.json' with {type:'json'};
import parent from '../../prism/workspace-demand/active/result.json' with {type:'json'};
assert.equal(application.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
function edit(path,at,text){
  const s=readFileSync(path,'utf8');
  assert.equal(s.split(at).length,2);
  writeFileSync(path,s.replace(at,text));
}
const run='bash .local/build/production.sh';
edit('native/assemble.sh',run,'patch --batch --fuzz=0 -d .local/build -p1 < native/words/provider.diff\n'+run);
const inputs=['native/words/view.rs','native/words/contract.diff','native/words/provider.diff',
  'tools/words/check.rs','tools/words/check.sh'];
const anchor="'native/assemble.sh'";
edit('tools/release-contract.mjs',anchor,anchor+','+inputs.map(JSON.stringify).join(','));
const manifest='decoder/distribution.json';
const files=JSON.parse(readFileSync(manifest));
files.paths.push(...inputs);
writeFileSync(manifest,JSON.stringify(files,null,2)+'\n');
// Derive each timing partition from the worker's validated OTel receipts.
// Capture it within the consumer's causal lease, including generation.
edit('tools/check-teams.mjs','const record=()=>row.graphs++;',`const record=({detail})=>{
        row.graphs++;
        (row.work??=[]).push(detail.work);
      };`);
// Preserve the validated work partition in health snapshots without
// retaining any graph, activation data or per-token history.
edit('src/native/sequences.mjs','const work={graphs:0,','const partitionNs=Object.create(null);\n      const work={graphs:0,');
edit('src/native/sequences.mjs','work.graphs++;',`work.graphs++;
          for(const [key,ns] of Object.entries(detail.work))
            partitionNs[key]=(partitionNs[key]??0)+ns;`);
edit('src/native/sequences.mjs','return {...work,elapsedMs:', 'return {...work,partitionNs:{...partitionNs},elapsedMs:');
edit('test/sequences.test.mjs','assert.equal(computation.operatorNs,44);',`assert.equal(computation.operatorNs,44);
  assert.deepEqual(computation.partitionNs,{dense:44,tail:10});
  computation.partitionNs.dense=0;
  assert.equal(pool.status().sequences[0].computation.partitionNs.dense,44);`);
edit('test/sequences.test.mjs','assert.equal(pool.status().sequences[0].computation.graphs,0);',`assert.equal(pool.status().sequences[0].computation.graphs,0);
  assert.deepEqual(pool.status().sequences[0].computation.partitionNs,{});`);
