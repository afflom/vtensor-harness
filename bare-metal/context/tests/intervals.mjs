// Drive two legal target layouts with the same byte-level oracle.
import {bankSource} from '../system/bank.mjs';
import {intervalProgram,footprint} from '../system/intervals.mjs';
import {writeFileSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const read=f=>readFileSync(f,'utf8');
const board=JSON.parse(read('system/board.json')).admission.prismModel.facets.desiredState.execution;
const program=intervalProgram(board);
const emitted=read('.local/system/platform.rs');
// The layout projection follows the allocator in the linked platform.
assert.ok(emitted.endsWith(program+bankSource(board)));
assert.equal(emitted.indexOf(program),emitted.lastIndexOf(program),'duplicate allocator');
let rejected=0;
function deny(f) {
  const copy=structuredClone(board);
  f(copy.extents);
  assert.throws(()=>intervalProgram(copy),assert.AssertionError);
  assert.throws(()=>footprint(copy,8),assert.AssertionError);
  rejected++;
}
function mutations(node,path) {
  for(const key of Object.keys(node)) {
    const target=x=>path.reduce((v,k)=>v[k],x);
    deny(x=>delete target(x)[key]);
    if(typeof node[key]==='object')mutations(node[key],[...path,key]);
    else deny(x=>target(x)[key]='undefined');
  }
}
mutations(board.extents,[]);
for(const edit of [
  x=>x.retire.result[0]='difference',x=>x.acquire.result[0]='union',
  x=>x.acquire.fits[2]='record',x=>x.acquire.start[2]='width',
  x=>x.reserve.charge[2]='end',x=>x.reserve.release[1]='published',
  x=>x.borrow.address[1][2][1]='count',x=>x.first[0]='quotient',
  x=>x.limit[0]='quotientUp',x=>x.borrow.bytes[1]='slot',
  x=>x.record[0]=x.record[1],x=>x.borrow.domain.reverse(),
  x=>x.acquire.code='callback',x=>x.retire.result.push('live')
])deny(edit);
const twin=structuredClone(board);
twin.extents.alignment.splice(1,2,'record','requested');
twin.extents.record.reverse();
const alternate=intervalProgram(twin);
assert.notEqual(program,alternate);
console.log('Rejected',rejected,'invalid extent relationships at link and reservation');
const dir=mkdtempSync(join(tmpdir(),'partition-'));
try {
  for(const [layout,body] of [[board,program],[twin,alternate]]) {
    const order=['end','left','right','largest'].map(name=>layout.extents.record.indexOf(name));
    const exe=join(dir,'oracle');
    const source=join(dir,'trial.rs');
    writeFileSync(source,'#[allow(dead_code)] mod physical {\n'+body+'\n}\n'+('const ORDER:[usize;4]='+JSON.stringify(order)+';\n')+read('tests/intervals.rs'));
    execFileSync('rustc',['--edition=2021','--test','-O','-Coverflow-checks=yes',source,'-o',exe],{stdio:'inherit'});
    execFileSync(exe,['--nocapture'],{stdio:'inherit'});
  }
} finally {rmSync(dir,{recursive:true});}
