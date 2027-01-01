import {readFileSync} from 'node:fs';
import {resolveProofs} from '../../../prism/obligations/resolution.mjs';

const rows=JSON.parse(readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(resolveProofs(rows)));
