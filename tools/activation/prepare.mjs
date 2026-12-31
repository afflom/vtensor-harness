import assert from 'node:assert/strict';
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {patchSet} from '../release-contract.mjs';
import parent from '../../prism/continuous/result.json' with {type:'json'};
import model from '../../prism/harness-model.json' with {type:'json'};

assert.equal(model.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
function edit(path,pattern,replacement){
  const s=readFileSync(path,'utf8');
  assert.equal(s.split(pattern).length,2,path);
  writeFileSync(path,s.replace(pattern,()=>replacement));
}
const inputs=readdirSync('native/activation').sort().map(name=>'native/activation/'+name);
const manifest='decoder/distribution.json';
const files=JSON.parse(readFileSync(manifest));
files.paths=files.paths.filter(file=>file!=='native/verify-stream.c').concat(inputs);
writeFileSync(manifest,JSON.stringify(files,null,2)+'\n');
edit('tools/release-contract.mjs',"'native/verify-stream.c'",inputs.map(JSON.stringify).join(','));
edit('native/host.sh','cc -O2 -Wall -Werror native/verify-stream.c -o "$root/build/bin/verify-stream"',
  'bash native/activation/build.sh "$root/build/bin/verify-stream" "$BLAKE3_CRATE"');
edit('native/pack.mjs',"'pages/licenses/libc.txt',","'pages/licenses/libc.txt', 'pages/licenses/blake3-CC0.txt',");
const path='src/native/cache.mjs';
edit(path,"import { spawnSync } from 'node:child_process';",`import {inspect as verify} from '../../native/activation/receipt.mjs';
import {resolveExtents} from '../../native/activation/domain.mjs';
import {capacity} from '../host/capacity.mjs';`);
edit(path,/async function verify\(path, shard, signal, runtime\) \{[\s\S]*?\n\}\n\n(?=\/\/ Resume only)/,'');
edit(path,/  const verified = \[\];[\s\S]*?(?=  if \(!equalKappa\(address\(verified\))/, `  const positions = shards.map(() => 0);
  const total = shards.reduce((n, shard) => n + shard.bytes, 0);
  const verified = await resolveExtents(shards, capacity().threads, options.signal,
    (shard, i, signal) => sdk.run('weights.acquire', async op => {
      const result = await acquire(paths[i], shard, { ...options, signal, progress(pos) {
        positions[i] = pos;
        options.progress?.(positions.reduce((n, size) => n + size, 0), total);
      }});
      positions[i] = result.bytes;
      op.bytes(result.bytes);
      return result;
    }));
`);
