import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {whole} from '../../prism/obligations/whole.mjs';
import {bindFolder} from '../../src/prism/whole-source.mjs';
import model from '../../prism/qwen.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export function compile(){
  const {program,...layout}=whole(model);
  const module="import {packageSource} from './package-source.mjs';\n"+
    'export const folder=('+bindFolder+')('+JSON.stringify(layout)+','+program+',packageSource);\n';
  return {module,layout,code:identity(module)};
}

if(import.meta.main){
  const dir=join(process.argv[2],'examples/main/.build/ui/apps/chat/src/lib/wllama');
  const path=join(dir,'wllama-server.ts');
  const {module,layout,code}=compile();
  let server=readFileSync(path,'utf8');
  for(const [a,b] of [
    ["import {packageSource} from './package-source.mjs';","import {folder} from './whole-source.mjs';"],
    ['const result = await packageSource(preset,files,pin,abort.signal);',
     'const {source:result,metadataBytes} = await folder(preset,files,pin,abort.signal);'],
    ['op.bytes(pin.headerBytes+pin.catalogBytes);','op.bytes(metadataBytes);']
  ])server=replace(server,a,b);
  writeFileSync(join(dir,'whole-source.mjs'),module,{flag:'wx'});
  writeFileSync(path,server);
  console.log(JSON.stringify({layout,code,server:identity(server)},null,2));
}
