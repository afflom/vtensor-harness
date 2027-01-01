// A calibration tile cannot prove the codec. Exercise the independent
// basis verifier and extend the existing signed-rank differential across
// the same private columns in every on-demand representation.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {identity} from '../../src/prism/intent.mjs';
import {witnesses} from './demand.mjs';

export function program(){
  const plan=witnesses();
  const terms={
    direct:'Expert::prepare(grid,bytes).unwrap().term(a.scale,&a.codes)',
    lookup:'rows::Substitution::prepare(grid,bytes).unwrap().resolve(a.scale,&a.codes,&bank[..])',
    compact:'match grid { Grid::Indexed=>rows::simd::Compact::read::<false>(bytes),Grid::Explicit=>rows::simd::Compact::read::<true>(bytes) }.unwrap().term(a.scale,&a.codes)'
  };
  assert.deepEqual(Object.keys(terms).sort(),plan.programs.toSorted());
  let source=readFileSync('tools/check-rank-rows.rs','utf8');
  function replace(pattern,text){
    assert.equal([...source.matchAll(pattern)].length,1);
    source=source.replace(pattern,()=>text);
  }
  replace(/let mut count = 0;/g,`let mut count = 0;
    let bank=[const { rows::Published::empty() }; rows::MINIMUM];`);
  replace(/sum \+= Expert::prepare\(grid, bytes\)[^;]+;/g,
    'let expected='+terms[plan.incumbent]+';\n'+plan.programs.filter(p=>p!==plan.incumbent)
      .map(p=>'assert_eq!(expected.to_bits(),('+terms[p]+').to_bits());').join('\n')+'\nsum+=expected;');
  return source;
}
export async function verify(){
  const dir=mkdtempSync(join(tmpdir(),'price-basis-'));
  try{
    const exe=join(dir,'basis');
    execFileSync('rustc',['--edition=2021','-O','tools/check-basis.rs','-o',exe]);
    const basis=execFileSync(exe,[],{encoding:'utf8'}).trim().split('\n');
    for(const name of ['rows.rs','grid.bin','symbols.rs','packed.rs','consequence.rs'])
      copyFileSync('prism/products/'+name,join(dir,name));
    copyFileSync('tools/browser-ranks.rs',join(dir,'ranks.rs'));
    copyFileSync('tools/packed-simd.rs',join(dir,'simd.rs'));
    // One root coordinate and just its pair coordinates force collisions.
    const [minimum]=readFileSync('prism/products/consequence.rs','utf8').match(/(?<=let roots = self\.len\(\) \/ )[^;]+/);
    writeFileSync(join(dir,'disclosed.rs'),readFileSync('prism/products/disclosed.rs','utf8')+
      '\npub mod packed;\npub mod simd;\npub const MINIMUM:usize='+minimum+';\n');
    const source=program();
    writeFileSync(join(dir,'check.rs'),source);
    execFileSync('rustc',['--edition=2021','--target','wasm32-unknown-unknown','--crate-type','cdylib',
      '-C','target-feature=+simd128','-O','check.rs'],{cwd:dir});
    const {instance}=await WebAssembly.instantiate(readFileSync(join(dir,'check.wasm')));
    return {basis,source:identity(source),scores:instance.exports.check()};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(JSON.stringify(await verify(),null,2));
