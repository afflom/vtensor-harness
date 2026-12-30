import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import test from 'node:test';

function scratch(t){
  const dir=mkdtempSync(join(tmpdir(),'prism-relation-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('ordered spans preserve logical coordinates and reject invalid selections',t=>{
  const binary=join(scratch(t),'laws');
  execFileSync('rustc',['--edition','2021','--test','native/relations/check.rs','-o',binary]);
  execFileSync(binary,[]);
});

test('reconstruct the admitted transfer implementation from the sealed parent',t=>{
  const tree=join(scratch(t),'tree');
  execFileSync(process.execPath,['tools/relations/materialize.mjs',tree]);
});
