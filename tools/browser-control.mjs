// Recreate the historical gather/placement pair for the comparative trials.
// Only disposable copies are patched. Refuse to overwrite any existing source.
import {cpSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

export function beforeReturnIndex(dir) {
  execFileSync('patch',['--batch','--fuzz=0','-R','-p1','-i',resolve('tools/return-index.patch')],{cwd:dir});
}

// The transport and residency receipts addressed the provider just before
// mapped rows. Reconstruct those bytes before unwinding the older views.
export function beforeMapping(dir) {
  beforeReturnIndex(dir);
  execFileSync('patch',['--batch','--fuzz=0','-R','-p1','-i',resolve('tools/mapped-rows.patch')],{cwd:dir});
  return kappa(readFileSync(join(dir,'src/prism/residency.mjs')));
}

export function control(dir) {
  cpSync('src/prism',join(dir,'src/prism'),{recursive:true,force:false,errorOnExist:true});
  const residency=beforeMapping(dir);
  const undo=(name,...args)=>execFileSync('patch',['--batch','--fuzz=0','-R','-i',
    resolve('tools/browser-'+name+'.patch'),...args],{cwd:dir});
  execFileSync('patch',['--batch','--fuzz=0','-R','-p1','-i',resolve('tools/rank-views.patch')],{cwd:dir});
  undo('extents','src/prism/placement.mjs');
  undo('resident','-p1');
  return residency;
}

export function original() {
  const dir=mkdtempSync(join(tmpdir(),'placement-'));
  try {
    const residency=control(dir);
    const read=name=>kappa(readFileSync(join(dir,'src/prism/'+name+'.mjs')));
    return {residency,gather:read('gather'),placement:read('placement')};
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
if(import.meta.main)control(resolve(process.argv[2]));
