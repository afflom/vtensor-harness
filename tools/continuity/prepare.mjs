// Extend the existing native source contract. The generic native patch
// inventory already binds the bytes in both the build and the client.
import assert from 'node:assert/strict';
import {readFileSync,appendFileSync} from 'node:fs';
import {patchSet} from '../release-contract.mjs';
import application from '../../prism/harness-model.json' with {type:'json'};
import parent from '../../prism/span-relations/result.json' with {type:'json'};
assert.equal(application.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
const source='native/workspace.patch';
assert.ok(readFileSync(source,'utf8').endsWith('\n'));
appendFileSync(source,readFileSync('native/continuity/causal.diff'));
assert.notEqual(patchSet(),parent.build.patchKappa);
