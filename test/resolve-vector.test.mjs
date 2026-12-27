import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync,openSync,closeSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Minimal typed decision tree with two profiles. Dispatch may read only
// profile and stage. A literal must retain the original per-lane request.
const runner=`fn vector_activation() {
    let mut slots = [0u64; 5];
    vtensor_vector_swiglu::run(profile, stage as u64, slots[0], slots[1], slots[3]);
    slots.get_mut(stage + 3);
}`;
const tree=`pub fn run(p0:u64) -> R<Adt0> {
    f0(p0, p1, p2, p3, p4)
}
pub fn f0(v0:u64) -> R<Adt0> {
    let a0 = v1;
    let a1 = 0u64;
    if nat_eq(a0, a1) {
        let a2 = v0;
        let a3 = 1u64;
        if nat_lt(a2, a3) {
            Ok(Adt0::C0(2u64, 0u64, 1u64))
        } else {
            Ok(Adt0::C1(v2))
        }
    } else {
        Ok(Adt0::C2(3u64))
    }
}`;
test('activation lowering preserves lane inputs and rejects unknown wires',t=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-vector-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const program=join(dir,'runner.rs'),typed=join(dir,'typed.rs');
  writeFileSync(program,runner);
  const generate=text=>{
    writeFileSync(typed,text);
    const path=join(dir,'output.rs');
    const fd=openSync(path,'w');
    try {
      const child=spawnSync(process.execPath,['native/resolve-vector.mjs',program,typed],
        {stdio:['ignore',fd,'pipe'],encoding:'utf8'});
      if(child.error) throw child.error;
      return {status:child.status,stdout:readFileSync(path,'utf8'),stderr:child.stderr};
    } finally {
      closeSync(fd);
    }
  };
  const result=generate(tree);
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/input\[i\]\*gate\[i\]/);
  assert.match(result.stdout,/vtensor_vector_swiglu::run\(1,0,u64::from\(input\[lane\].to_bits\(\)\)/);
  assert.equal(result.stdout.match(/Ok\(s3\)/g).length,2);
  for(const malformed of [tree.replace('= v1;', '= v2;'),tree.replace('C2(3u64)','C2(5u64)'),
    tree.replace('C0(2u64','C0(9u64'),tree.replace('C0(2u64','C0(v2')])
    assert.notEqual(generate(malformed).status,0);
});
