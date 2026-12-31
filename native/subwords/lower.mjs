// Change the coordinates of an admitted exact sum. Keep both input
// producers, the signed product, the carry, the rounding and every guard.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import parent from '../../prism/lanes/numerical.json' with {type:'json'};

const sha=b=>createHash('sha256').update(b).digest('hex');
const pow=n=>1n<<BigInt(n);
const bits=type=>type.BYTES_PER_ELEMENT*Math.log2(Uint8Array.of(-1)[0]+1);

// Derive all physical coordinates from binary32 and the product word.
// Only divisors of the source radix avoid crossing a bin boundary.
export function geometry(){
  const word=bits(BigInt64Array),storage=bits(Float32Array);
  const raw=new Uint32Array(new Float32Array([1]).buffer)[0];
  const precision=1+Math.log2((raw&-raw)>>>0);
  const field=storage-precision;
  const nonfinite=pow(field)-1n;
  const exponent=Number((nonfinite-1n)-1n); // exponent after saturating subtraction
  const product=(pow(precision)-1n)**2n;
  const max=pow(word-1)-1n;
  const widths=[];
  for(let width=1;width<=word;width*=2){
    const terms=max/(product*pow(width-1));
    if(terms>1n)widths.push({width,terms:Number(terms)});
  }
  assert(widths.length);
  const {width,terms}=widths.at(-1);
  const ratio=word/width;
  const cells=Math.floor((exponent+exponent)/word+1)*ratio;
  const factorType=[Uint8Array,Uint16Array,Uint32Array].find(t=>bits(t)>=field);
  assert(factorType&&Number.isSafeInteger(terms)&&Number.isInteger(ratio));
  const coordinates=[];
  for(let e=0;e<=exponent+exponent;e++){
    const cell=Math.floor(e/width);
    const group=Math.floor(cell/ratio);
    const shift=e%width;
    const offset=width*(cell%ratio);
    assert(cell<cells&&group===Math.floor(e/word));
    assert.equal(shift+offset,e%word);
    assert(product*pow(shift)*BigInt(terms)<=max);
    coordinates.push([group,cell,offset,shift]);
  }
  return {word,precision,field,exponent,product:String(product),width,terms,ratio,cells,
    factor:'u'+bits(factorType),coordinates:identity(coordinates)};
}

export function lower(ops,radix,prior){
  const admitted=[parent.linux,parent.browser].find(v=>v.output===sha(ops));
  assert(admitted,'Unadmitted consumer');
  assert.deepEqual(prior,admitted);
  assert.equal(sha(radix),prior.reducer,'Unadmitted reduction');
  const layout=geometry();
  const {width,terms,cells,ratio,factor,precision,exponent}=layout;
  let text=radix;
  function replace(from,to){
    assert.equal(text.split(from).length,2,'Unresolved reduction boundary');
    text=text.replace(from,()=>to);
  }
  // A finite exponent fits the field exactly. Widen before adding.
  replace('exponent: u32,','exponent: '+factor+',');
  replace('exponent: e.saturating_sub(1),','exponent: '+factor+'::try_from(e.saturating_sub(1)).ok()?,');
  replace('(a.exponent + b.exponent) as usize','usize::from(a.exponent) + usize::from(b.exponent)');
  const lane='bins[e / WORD] += i128::from(product) << (e % WORD);';
  const update=lane.replace('bins','cells').replaceAll('WORD','STEP').replace('i128::from(product)','product');
  // The inverse is the original accumulation at the aligned subword
  // origin. No floating-point operation is reassociated.
  const merge=lane.replace('bins[e / WORD]','*bin').replace('product','*cell').replace('e % WORD','ordinal * STEP');
  // Direct consumes one wide addition per term, expansion one per cell.
  // On ties the direct representation also needs no temporary cells.
  const start=text.indexOf('        for (&b, a) in rhs.iter()');
  const end=text.indexOf('        let mut carry = 0;',start);
  assert(start>=0 && end>start);
  const direct=text.slice(start,end).trimEnd();
  assert(direct.includes(lane));
  const indent=s=>s.replace(/^/gm,'    ');
  replace(direct,indent(direct.replace(lane,update)));
  replace('for rhs in y.chunks(SPAN) {',`const STEP: usize = ${width};
    const TERMS: usize = ${terms};
    const RATIO: usize = ${ratio};
    const CELLS: usize = ${cells};
    const _: () = {
        assert!(FRAC + 1 == ${precision});
        assert!(WORD == STEP * RATIO && WORD == i64::BITS as usize);
        assert!(2 * (f32::MAX_EXP - 1) - 1 == ${exponent});
        assert!(CELLS.is_multiple_of(RATIO) && CELLS / RATIO <= WORDS);
        assert!(TERMS <= SPAN);
        assert!(TERMS as i128 == i64::MAX as i128 / ((MAX_FACTOR * MAX_FACTOR) << (STEP - 1)));
    };
    for rhs in y.chunks(TERMS) {
        if rhs.len() <= CELLS {
${indent(direct)}
        } else {
            let mut cells = [0i64; CELLS];`);
  replace('let mut carry = 0;',`    for (bin, group) in bins.iter_mut().zip(cells.as_chunks::<RATIO>().0) {
                for (ordinal, cell) in group.iter().enumerate() {
                    ${merge}
                }
            }
        }
        let mut carry = 0;`);
  return {text,proof:{input:prior.output,inputReducer:prior.reducer,output:sha(ops),reducer:sha(text),
    contract:prior.contract,layout}};
}
if(import.meta.main){
  const [src,out,parentPath]=process.argv.slice(2);
  const file=join(src,'radix.rs');
  const {text,proof}=lower(readFileSync(join(src,'ops.rs')),readFileSync(file,'utf8'),JSON.parse(readFileSync(parentPath)));
  writeFileSync(file,text);
  writeFileSync(out,JSON.stringify(proof,null,2)+'\n');
}
