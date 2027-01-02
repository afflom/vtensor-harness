// Keep the independent interleave and binary16 oracles. Compare the
// fields while the borrow is live, including the absence of a call on error.
import {readFileSync,writeFileSync,mkdtempSync,copyFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {scope} from './lower.mjs';
import {lower} from '../interleave/lower.mjs';
import {replace} from '../ready/lower.mjs';
const read=f=>readFileSync(f,'utf8');
const expose=s=>s.replace(/pub struct Block[^{]*\{[^]*?\n\}/,body=>body.replace(/^    (\w+):/gm,'    pub $1:'));
export async function oracle(){
  const dir=mkdtempSync(join(tmpdir(),'prism-borrow-'));
  try{
    const original=read('prism/products/rows.rs');
    const {source:coordinates}=lower(original);
    const {body,fields}=scope();
    let check=read('tools/interleave/check.rs');
    const [pair]=check.match(/let right = rows::Block::prepare[^]*?\n                \}/g);
    const [fold]=pair.match(/a\.apply[^]*?b.finish\(\).+;/g);
    check=replace(check,pair,`let mut seen=false;
                let right=rows::Block::scoped(other,bytes,|r| {
                    assert!(!seen);
                    seen=true;
                    let l=left.as_ref().unwrap();
                    compare_fields(l,r);
                    ${fold}
                });
                assert_eq!(left.is_some(),seen);
                assert_eq!(right.is_some(),seen);`);
    let sweep=read('tools/coefficient-grant/oracle.mjs').split('check+=String.raw`')[1].split('`;')[0];
    for(const [key] of fields)sweep=replace(sweep,'l.'+key+',r.'+key,'&l.'+key+',r.'+key);
    sweep=replace(sweep,'let mut slot=rows::Block::default();','');
    sweep=replace(sweep,'slot.prepare(other,&raw[..len])','rows::Block::scoped(other,&raw[..len],|_|panic!())');
    const [slot]=sweep.match(/\/\/ A live coefficient[^]*?\n                    \}/g);
    check+=replace(sweep,slot,`let reference=original::Block::prepare(kind,&raw[..size]);
                    let mut seen=false;
                    let result=rows::Block::scoped(other,&raw[..size],|r| {
                        assert!(!seen);
                        seen=true;
                        compare_fields(reference.as_ref().unwrap(),r);
                    });
                    assert_eq!(reference.is_some(),seen);
                    assert_eq!(result.is_some(),seen);`);
    for(const name of ['consequence.rs','grid.bin'])copyFileSync('prism/products/'+name,join(dir,name));
    for(const [key,value] of Object.entries({original:expose(original),rows:expose(body),coordinates,check}))
      writeFileSync(join(dir,key+'.rs'),value);
    execFileSync('rustc',['--edition','2021','-O','--target','wasm32-unknown-unknown','--crate-type','cdylib','-Ctarget-feature=+simd128','check.rs'],{cwd:dir});
    const {instance}=await WebAssembly.instantiate(readFileSync(join(dir,'check.wasm')));
    return {activations:instance.exports.verify(),scales:instance.exports.scales()};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(JSON.stringify(await oracle()));
