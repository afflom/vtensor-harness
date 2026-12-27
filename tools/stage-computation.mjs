// Preserve the signed release tree while checking a new component against
// exactly the same grant, host, admission and telemetry dependencies.
import {cpSync,mkdirSync,symlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';

export function stage(root) {
  const out=resolve(root);
  mkdirSync(join(out,'src'));
  cpSync('src/prism',join(out,'src/prism'),{recursive:true});
  for(const path of ['prism','node_modules','src/telemetry.mjs'])
    symlinkSync(resolve(path),join(out,path));
  execFileSync('patch',['--batch','--fuzz=0','-p1','-i',resolve('tools/computation.patch')],{cwd:out});
}
if(import.meta.main)stage(process.argv[2]);
