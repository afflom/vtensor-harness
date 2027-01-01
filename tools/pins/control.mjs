import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {check} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import control from '../../prism/pins/control.json' with {type:'json'};

// Resolve immutable evidence from the exact release whose worker is timed.
const {revision,graph}=control;
assert.match(revision,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const read=path=>execFileSync('git',['show',revision+':'+path],{encoding:'utf8'});
export const baseline=JSON.parse(read('prism/pins/lifecycle.json'));
const inputs=['tools/pins/sample.mjs','tools/pins/suite.mjs'].map(path=>[path,identity(read(path))]);
assert.equal(graph.steps.find(x=>x.id==='lifecycle').payloadKappa,identity({value:baseline,inputs}));
export const priorSeal=check(graph,JSON.parse(read('prism/pins/equivalence.json')));
