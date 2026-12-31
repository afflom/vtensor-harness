import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {plan,verify} from '../words/verify.mjs';
import {issue,writeRecord} from '../qualify-flows.mjs';
import parent from '../../prism/continuous/emission.json' with {type:'json'};
import {default as evidence} from '../../prism/continuous/contractions.json' with {type:'json'};
const [dir]=process.argv.slice(2);
const {checks}=evidence;
// Only the authenticated loader changes. Carry the exhaustive arithmetic
// proof forward iff the entire executable arithmetic contract is unchanged.
const read=source=>source.validation.prismModel.facets.desiredState;
const a=read(parent),b=read(JSON.parse(readFileSync(join(dir,'emission.json'))));
assert.equal(a.runtime.native.providerSha256,b.runtime.native.providerSha256);
assert.deepEqual({...a.execution.schedule,previousProvider:a.runtime.native.providerSha256},b.execution.schedule);
assert.equal(verify('prism/continuous')!==undefined,true);
const receipt=await issue(plan(dir,checks));
writeRecord(join(dir,'contractions.json'),{checks,receipt});
verify(dir);
