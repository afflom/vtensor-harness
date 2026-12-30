import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {writeRecord} from '../qualify-flows.mjs';

const output=process.argv[2];
const read=name=>JSON.parse(readFileSync(join(output,name+'.json')));
const rows=readFileSync(0,'utf8').trim().split('\n').map(line=>JSON.parse(line));
const {browser,linux}=rows.pop();
const {execution}=read('emission').validation.prismModel.facets.desiredState;
assert.deepEqual(browser,read('browser').equations);
assert.deepEqual(linux,execution.schedule.equations);
assert.deepEqual(browser.contract,linux.contract);
writeRecord(join(output,'numerical.json'),Object.assign({},...rows));
