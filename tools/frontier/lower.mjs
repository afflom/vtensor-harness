// Split a consumer-local refusal from a common operand refusal. Accept only
// the reviewed program. Keep the exact prepare, term and normalization calls.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import parent from '../../prism/concurrent-products.json' with {type:'json'};
export const source=()=>readFileSync('prism/products/concurrent.rs','utf8');
export function lower(input=source()){
  assert.equal(kappa(Buffer.from(input)),parent.program,'Unadmitted concurrent contraction');
  const field=/pub output: [^,]+,/g;
  const normalize=/consumer\.output\[r\] = (matrix\.grid\.normalize\(consumer\.output\[r\]\))\?;/g;
  for(const site of [field,normalize])assert.equal(input.match(site)?.length,1);
  return input.replace(field,'$&\n    pub rejected: bool,')
    .replace(normalize,'match $1 { Some(value)=>consumer.output[r]=value, None=>consumer.rejected=true }');
}
// Reuse the published fixture generator and independent ordered reference.
export function fixture(){
  const src=readFileSync('tools/measure-concurrent.rs','utf8');
  function part(from,to){
    const a=src.indexOf(from),b=src.indexOf(to,a);
    assert(a>=0&&b>a);
    return src.slice(a,b);
  }
  return [part('    assert_eq!(width','    let mut trial'),
    part('    let mut targets = reference','    let direct ='),
    '    refusals(matrices[routes[0][0]], &inputs[0], &reference[..rows]);',
    '    (grid, rows, codes, reference)'].join('\n');
}
if(import.meta.main){
  const dir=process.argv[2];
  writeFileSync(join(dir,'physical.rs'),lower());
  writeFileSync(join(dir,'fixture.rs'),'{\n'+fixture()+'\n}');
  writeFileSync(join(dir,'activation.rs'),readFileSync('tools/measure-concurrent.rs','utf8')
    .split('let inputs: Vec<Vec<_>> = ')[1].split('let matrices:')[0].trim().replace(/;$/,''));
}
