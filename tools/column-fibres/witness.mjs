// Cross-check every queried block against the released compact decoder.
// Strip the vector constructor only after proving its ordered lane list.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import {derive} from '../linear-use/lower.mjs';
import {layout} from '../grid-index/lower.mjs';

export function witness(){
  const read=f=>readFileSync(f,'utf8');
  const {target}=derive();
  const [body]=target.match(/let \(codes, high, signs, factor\) = block.group\(g\);[^]*?\n            \};/g);
  const [,calls]=target.match(/let at = [^]*?\n            \};\s*\(\s*([^]*?)i16x8_splat\(factor\)/);
  assert.deepEqual([...calls.matchAll(/at\((\d+)\)/g)].map(m=>Number(m[1])),
    Array.from({length:layout().words},(_,i)=>i));
  const [fields]=read('prism/products/disclosed.rs').match(/fn fields<const EXPLICIT:[^]*?\n\}/g);
  const path=k=>JSON.stringify(resolve('prism/products/'+k+'.rs'));
  const source=replace(read('tools/column-fibres/witness.rs'),
    '// The compiler supplies the two checked decoders here.',`
    include!(${path('rows')});
    ${fields}
    #[path=${path('packed')}] mod packed;
    fn compact<const HIGH: bool>(bytes:&[u8])->[i16;LANES] {
      use packed::*;
      let block=Encoded::<HIGH>::read(bytes).unwrap();
      let mut output=[0;LANES];
      for (g,chunk) in output.chunks_exact_mut(GROUP).enumerate(){
        ${replace(body,'super::LOW','LOW')}
        for (i,out) in chunk.chunks_exact_mut(GRID).enumerate(){
          for (v,y) in out.iter_mut().zip(at(i).to_le_bytes()){
            *v=i16::from(y as i8)*factor;
          }
        }
      }
      output
    }`);
  const dir=mkdtempSync(join(tmpdir(),'prism-witness-'));
  try{
    const executable=join(dir,'witness');
    execFileSync('rustc',['--edition','2021','-O','-o',executable,'-'],{input:source});
    return execFileSync(executable,{encoding:'utf8'});
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)process.stdout.write(witness());
