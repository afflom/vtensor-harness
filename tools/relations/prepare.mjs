// Extend the authenticated provider with a complete source bundle. The
// package and distribution use the very same set of transformation inputs.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {patchSet} from '../release-contract.mjs';
import application from '../../prism/harness-model.json' with {type:'json'};
import parent from '../../prism/word-views/result.json' with {type:'json'};
assert.equal(application.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
const bundle='native/relations';
const inputs=readdirSync(bundle).sort().map(file=>bundle+'/'+file);
const manifest='decoder/distribution.json';
const files=JSON.parse(readFileSync(manifest));
const anchor="'native/assemble.sh'";
function edit(path,at,text){
  const s=readFileSync(path,'utf8');
  assert.equal(s.split(at).length,2,path);
  writeFileSync(path,s.replace(at,()=>text));
}
edit('tools/release-contract.mjs',anchor,anchor+','+inputs.map(JSON.stringify).join(','));
files.paths.push(...inputs);
writeFileSync(manifest,JSON.stringify(files,null,2)+'\n');
// Insert the lowering at the provider's source boundary, before compilation.
const build='bash .local/build/production.sh';
edit('native/assemble.sh',build,
  `sed -i '/^export CARGO_TARGET_DIR=/i source ${bundle}/lower.sh' .local/build/production.sh
grep -Fxq 'source ${bundle}/lower.sh' .local/build/production.sh
${build}`);
