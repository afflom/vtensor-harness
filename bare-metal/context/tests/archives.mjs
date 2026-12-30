import assert from 'node:assert/strict';
import fs from 'node:fs';
import {runtimeCompiler} from '../system/contract.mjs';
const boardCompiler=await runtimeCompiler(process.env.HARNESS);
for(const name of fs.readdirSync('checks')) {
  if(!fs.existsSync('checks/'+name+'/decoder.json'))continue;
  const archive=boardCompiler.admit(JSON.parse(fs.readFileSync('checks/'+name+'/decoder.json')));
  assert.equal(archive.modelKappa,JSON.parse(fs.readFileSync('checks/'+name+'/provider.json')).decoder);
}
