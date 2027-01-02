// Inspect only the compiler-derived symbols. A count of memory.copy sites
// says nothing about register spills or actual traffic to physical memory.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {identity} from '../../src/prism/intent.mjs';
import {lower} from './lower.mjs';

export function inspect(text,symbols){
  const sections=text.trimEnd().split(/(?=^  \(func )/m);
  const entries=sections.map(s=>{
    const [header,...body]=s.split('\n');
    const name=header.trim().split(/\s+/)[1].slice(1);
    const calls=[],stats={dot:0,copies:0,shuffles:0};
    for(const line of body){
      const [op,arg]=line.trim().split(/\s+/);
      assert(op==='memory.fill'||!op.startsWith('memory.')&&!op.includes('call')||
        op==='call'&&/^\$"?core::panicking::/.test(arg),line);
      if(op==='call')calls.push(line.trim());
      if(op==='i32x4.dot_i16x8_s')stats.dot++;
      if(op==='i8x16.shuffle')stats.shuffles++;
    }
    assert(stats.dot>0);
    return [name,{stats,calls,body:identity(s.trimEnd())}];
  });
  assert.deepEqual(entries.map(([name])=>name).sort(),symbols.toSorted());
  return Object.fromEntries(entries);
}
export function image(file,proof){
  const names=proof.symbols.map(([symbol])=>symbol);
  const module=createHash('sha256').update(readFileSync(file)).digest('hex');
  // Match complete names only. No dependence on table order or function IDs.
  const text=execFileSync('bash',['-o','pipefail','-c',`
    wasm-tools print "$1" | LC_ALL=C awk -v names="$2" '
      BEGIN {n=split(names,a);for(i=1;i<=n;i++) keep["$" a[i]]=1}
      /^  \\(func / {show=($2 in keep)} show'`,'inspect',file,names.join(' ')],{encoding:'utf8'});
  return {module,sites:inspect(text,names)};
}
if(import.meta.main)console.log(JSON.stringify(image(process.argv[2],lower().proof),null,2));
