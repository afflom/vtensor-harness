// Each measurement starts without the previous worker's live results.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {measureFamily,variants} from './shared-provider.mjs';

const [build,directory,folder,choice]=process.argv.slice(2);
const read=(root,name)=>JSON.parse(readFileSync(join(root,name)));
if(folder){
  const result=choice==='selection'?
    await measureFamily(build,directory,variants,variants.map(n=>read(folder,n))):
    await measureFamily(build,directory,[choice]);
  writeFileSync(join(folder,choice),JSON.stringify(result),{flag:'wx',mode:0o600});
}else{
  const root=mkdtempSync(join(tmpdir(),'prism-coverage-'));
  try{
    for(const name of [...variants,'selection']){
      execFileSync(process.execPath,[fileURLToPath(import.meta.url),build,directory,root,name],{stdio:'inherit'});
    }
    console.log(JSON.stringify({calibrations:variants.map(n=>read(root,n)),selection:read(root,'selection')},null,2));
  }finally{rmSync(root,{recursive:true,force:true});}
}
