import {runtimeCompiler} from './contract.mjs';
import {bindBoard,boardFiles} from './board.mjs';
import fs from 'node:fs';
const runtime=await runtimeCompiler(process.argv[2]);
const parent=runtime.admit(JSON.parse(fs.readFileSync(0,'utf8')));
const {platform,protocol}=boardFiles(bindBoard(runtime,parent));
process.stdout.write(JSON.stringify({platform,protocol}));
