// The UI shares its dependency tree with the verified control. Resolve
// the package entry from the measured tree, never from that symlink.
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {worker} from '../demand/outcomes.mjs';
const tree=resolve(process.argv[2]);
const measured=JSON.parse(readFileSync(join(tree,'pins.json')));
assert.deepEqual(worker(tree),measured.proof);
const config=join(tree,'examples/main/.build/ui/apps/chat/vite.config.wllama.ts');
const source=readFileSync(config,'utf8');
const marker='resolveId(id) {';
assert.equal(source.split(marker).length,2);
const bound=source.replace(marker,`enforce: 'pre',
    resolveId(id) {
      if (id === '@wllama/wllama') return resolve(WLLAMA_ROOT, 'esm/index.js');`);
writeFileSync(config+'.next',bound,{flag:'wx'});
renameSync(config+'.next',config);
