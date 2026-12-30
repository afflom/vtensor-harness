import {runtimeCompiler} from './contract.mjs';
import {bindBoard,boardFiles} from './board.mjs';
import fs from 'node:fs';
const runtime=await runtimeCompiler(process.argv[2]);
const parent=runtime.admit(JSON.parse(fs.readFileSync(0,'utf8')));
process.stdout.write(boardFiles(bindBoard(runtime,parent)).platform);
