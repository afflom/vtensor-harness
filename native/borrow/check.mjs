// Instantiate the released, exhaustive cross-layout tests on actual
// GroupedQ8Block fields. Each kernel consumes its own activation ABI.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
const [dir,src,grouped]=process.argv.slice(2);
const read=p=>readFileSync(p,'utf8');
const block=read(grouped).match(/#\[repr\(C\)\]\s*#\[derive.*?\]\s*pub struct GroupedQ8Block \{[\s\S]*?\n\}/)[0];
assert(block.includes('codes: [i8; BLOCK_LANES]')&&block.includes('sums: [i16; GROUP_WIDTH]'));
assert(read(grouped).includes('const BLOCK_LANES: usize = GROUP_WIDTH * GROUP_WIDTH;'));
for(const file of ['packed.rs','leaf-x86.rs'])copyFileSync(join(src,file),join(dir,'borrow-'+file));
copyFileSync(join(src,'products/symbols.rs'),join(dir,'symbols.rs'));
const lane=join(dir,'borrow-leaf-x86.rs');
writeFileSync(lane,read(lane).replace('path = "packed.rs"','path = "borrow-packed.rs"'));
let source=read('tools/check-packed.rs');
function lift(key,value){
  assert.equal(source.split(key).length,2,String(key));
  source=source.replace(key,()=>value);
}
lift('#[path = "leaf-x86.rs"]\nmod next;\n#[path = "indexed.rs"]\nmod prior;',
  '#[path = "leaf-x86.rs"]\nmod prior;\n#[path = "borrow-leaf-x86.rs"]\nmod next;');
lift('symbols::{Block, Operand},','symbols::{Block, Operand as Packed},');
lift('let mut published = vec![Block::EMPTY;', 'let mut published = vec![product::symbols::NativeBlock::EMPTY;');
lift('prior::View::Resident(&published)','prior::View::Resident(&prepared)');
lift('next::View::Resident(black_box(&prepared))','next::View::Resident(black_box(&published))');
lift('fn check(grid:',`const BLOCK_LANES:usize=LANES;
const GROUP_WIDTH:usize=BLOCK_LANES.isqrt();
${block}
type Operand=GroupedQ8Block;
fn natural(codes:[i8; LANES],scale:f32)->Operand{
    Operand{codes,scale,sums:[0; GROUP_WIDTH]}
}
fn packed<'a>(x: impl Iterator<Item=&'a [Operand]>) -> Vec<Vec<Packed>> {
    x.map(|row|row.iter().map(|a|Packed::new(&a.codes,a.scale).unwrap()).collect()).collect()
}
fn check(grid:`);
lift('Operand::new(&codes, if k % 2 == 0 { 0.25 } else { -0.5 }).unwrap()',
     'natural(codes, if k % 2 == 0 { 0.25 } else { -0.5 })');
lift('Operand::new(&codes, 1.).unwrap()', 'natural(codes, 1.)');
for(const line of ['let mut prepared = vec![Block::EMPTY; rows * blocks];','let mut expected = vec![0.; rows * LANES];']){
  lift(line,`let staging=packed(inputs.iter().copied());
    let staged:Vec<_>=staging.iter().map(Vec::as_slice).collect();
    ${line}`);
}
for(const key of ['.publish(&raw, &mut prepared, &inputs','.fold(prior::View::Resident(&prepared), &inputs',
  '.fold(prior::View::Encoded(black_box(&raw)), &inputs','.fold(prior::View::Encoded(&raw), &inputs']){
  lift(key,key.replace('&inputs','&staged'));
}
lift('let mut samples = [0; 3];','let mut samples = [0; 4];');
lift('for mode in [0, 1, 2, 2, 1, 0]', 'for mode in [0, 1, 2, 3, 3, 2, 1, 0]');
lift('            _ => unreachable!(),',`            3 => reference.fold(prior::View::Resident(black_box(&prepared)), &staged, 0, &mut out),
            _ => unreachable!(),`);
lift('.zip(expected)\n        .all(|(x, y)| x.to_bits() == y.to_bits()));\n    println!', `.zip(&expected)
        .all(|(x, y)| x.to_bits() == y.to_bits()));
    let mut held = vec![product::symbols::NativeBlock::EMPTY; rows];
    let kernel = next::Kernel::admit(grid).unwrap();
    answer.fill(f32::NAN);
    kernel.publish(&raw, &mut held, &inputs, &mut answer).unwrap();
    assert!(answer.iter().zip(&expected).all(|(x,y)| x.to_bits()==y.to_bits()));
    answer.fill(f32::NAN);
    kernel.fold(next::View::Resident(&held), &inputs, 0, &mut answer).unwrap();
    assert!(answer.iter().zip(&expected).all(|(x,y)| x.to_bits()==y.to_bits()));
    println!`);
writeFileSync(join(dir,'borrow-check.rs'),source);
