// Reuse the original coordinate sweep, including its independent original
// layout. Inspect every field of the prepared value as well as each fold.
import {readFileSync,writeFileSync,mkdtempSync,copyFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {prepare} from './lower.mjs';
import {lower} from '../interleave/lower.mjs';
import {replace} from '../ready/lower.mjs';

const read=f=>readFileSync(f,'utf8');
const expose=s=>s
  .replace(/pub struct Block \{[^]*?\n\}/,body=>body.replace(/^    (\w+):/gm,'    pub $1:'));
export async function oracle(order){
  const dir=mkdtempSync(join(tmpdir(),'prism-block-'));
  try{
    const original=read('prism/products/rows.rs');
    const {rows,source:coordinates}=lower(original);
    let check=read('tools/interleave/check.rs');
    check=replace(check,'let other = rows::Encoding::$encoding;', 'let other = rows::Encoding::$encoding;\n            let mut target = rows::Block::default();');
    check=replace(check,'rows::Block::prepare(other, bytes)','target.prepare(other, bytes).map(|()| &target)');
    check=replace(check,'b.apply(&r,','compare_fields(&l,r);\n                        b.apply(r,');
    check+=String.raw`
fn compare_fields(l:&original::Block, r:&rows::Block) {
    assert_eq!(l.scale.to_bits(), r.scale.to_bits());
    assert_eq!(l.minimum.map(f32::to_bits), r.minimum.map(f32::to_bits));
    assert_eq!(l.minima,r.minima);
    assert_eq!(l.coefficients,r.coefficients);
}

#[no_mangle]
pub fn scales() -> usize {
    let mut checked=0;
    macro_rules! test {
        ($kind:ident,$tail:expr) => {{
            let kind=original::Encoding::$kind;
            let other=rows::Encoding::$kind;
            let mut raw=[0xff;LANES];
            let mut slot=rows::Block::default();
            let size=kind.bytes();
            let half=core::mem::size_of::<u16>();
            for len in 0..size {
                assert!(slot.prepare(other,&raw[..len]).is_none());
            }
            let range=if $tail {size-half..size} else {0..2*half};
            raw[range.clone()].fill(0);
            for offset in range.step_by(half) {
                for bits in (u16::MIN..=u16::MAX).rev() {
                    raw[offset..offset+half].copy_from_slice(&bits.to_le_bytes());
                    // A live coefficient can never equal i16::MIN in these
                    // formats. SignedSix has no minimum correction.
                    slot.coefficients.fill(i16::MIN);
                    if !$tail {slot.minima.fill(i16::MIN);}
                    slot.scale=f32::NAN;
                    slot.minimum=Some(f32::NAN);
                    let result=slot.prepare(other,&raw[..size]);
                    match (original::Block::prepare(kind,&raw[..size]),result) {
                        (None,None)=>(),
                        (Some(reference),Some(()))=>compare_fields(&reference,&slot),
                        _=>panic!()
                    }
                    checked+=1;
                }
            }
        }}
    }
    test!(AffineFour,false);
    test!(AffineFive,false);
    test!(SignedSix,true);
    checked
}
`;
    for(const file of ['consequence.rs','grid.bin'])copyFileSync('prism/products/'+file,join(dir,file));
    for(const [name,text] of Object.entries({rows:expose(prepare(undefined,order)),original:expose(rows),coordinates,check}))
      writeFileSync(join(dir,name+'.rs'),text);
    execFileSync('rustc',['--edition','2021','-O','--target','wasm32-unknown-unknown','--crate-type','cdylib','-Ctarget-feature=+simd128','check.rs'],{cwd:dir});
    const {instance}=await WebAssembly.instantiate(readFileSync(join(dir,'check.wasm')));
    return {activations:instance.exports.verify(),scales:instance.exports.scales()};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(JSON.stringify(await oracle(JSON.parse(process.argv[2]))));
