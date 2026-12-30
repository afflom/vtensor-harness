import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {patchSet} from '../release-contract.mjs';
import parent from '../../prism/ordering/result.json' with {type:'json'};
import application from '../../prism/harness-model.json' with {type:'json'};

assert.equal(application.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
const bundle=['native/readiness/host.diff','native/readiness/provider.diff'];
function append(path,anchor,extra){
  const src=readFileSync(path,'utf8');
  assert.equal(src.split(anchor).length,2);
  writeFileSync(path,src.replace(anchor,()=>anchor+extra));
}
append('native/host.sh','patch --batch --fuzz=0 -d "$root" -p1 < native/workspace.patch',
  '\npatch --batch --fuzz=0 -d "$root" -p1 < '+bundle[0]);
append('tools/release-contract.mjs',"'native/host.sh'",','+bundle.map(JSON.stringify).join(','));
const manifest='decoder/distribution.json';
const files=JSON.parse(readFileSync(manifest));
files.paths.push(...bundle);
writeFileSync(manifest,JSON.stringify(files,null,2)+'\n');
execFileSync('patch',['--batch','--fuzz=0','-p1','-i',bundle[1]]);
