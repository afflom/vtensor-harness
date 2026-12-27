import assert from 'node:assert/strict';
import {inventory, prediction} from '../src/prism/nextn.mjs';
import {checkpointHeaders} from './checkpoint-headers.mjs';

const headers = await checkpointHeaders(process.argv[2]);
const roles = inventory(headers);
if (!process.argv.includes('--inspect')) assert.deepEqual(roles,prediction.roles);
console.log(JSON.stringify(roles));
