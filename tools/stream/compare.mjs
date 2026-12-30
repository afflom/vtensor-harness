import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {writeRecord} from '../qualify-flows.mjs';

const [output,web,layer='stream']=process.argv.slice(2);
const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file+'.json')));
const lines=readFileSync(0,'utf8').trim().split('\n');
const rows=lines.filter(s=>s.startsWith('{')).map(s=>JSON.parse(s));
const {browser,linux}=rows.pop();
assert.deepEqual(browser,read(web,layer));
assert.deepEqual(linux,read(output,'emission').validation.prismModel.facets.desiredState.execution.schedule[layer]);
assert.deepEqual(browser.contract,linux.contract);
assert.equal(browser.reducer,linux.reducer);
writeRecord(join(output,'numerical.json'),{linux,browser,checks:Object.assign({},...rows)});
