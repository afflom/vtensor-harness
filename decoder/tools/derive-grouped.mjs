import {readFileSync,writeFileSync} from 'node:fs';
import {resolveLayout} from '../src/prism/grouped-layout.mjs';

// A single lexical binding per physical load and per decoded factor.
// Both the activation packet and coefficient consumers visit in logical order.
function body(kind){
  const {address,bytes,width,bias,signed,factors,stripes}=resolveLayout(kind);
  const lines=[
    '// '+address,
    'const _: () = assert!(Encoding::'+kind+'.bytes() == '+bytes+
      ' && HALF_GROUP == '+width+' && PARTS == '+stripes.length+');',
    'assert_eq!(w.len(), '+bytes+');'
  ];
  const loads=new Set(),seen=new Set();
  function load({byte}){
    const key='v'+byte;
    if(!loads.has(key)){
      lines.push('let '+key+' = lanes::load(w['+byte+'..'+(byte+width)+'].try_into().unwrap());');
      loads.add(key);
    }
    return key;
  }
  function assemble(parts){
    return parts.map(({byte,shift,bits,to})=>
      '(((w['+byte+'] >> '+shift+') & '+(2**bits-1)+') << '+to+')').join(' | ');
  }
  for(const [i,{factor,low,high}] of stripes.entries()){
    if(!seen.has(factor)){
      const {scale,min}=factors[factor];
      lines.push('let s'+factor+' = i16::from(('+assemble(scale)+')'+(signed?' as i8':'')+');');
      if(min)lines.push('let m'+factor+' = '+assemble(min)+';');
      seen.add(factor);
    }
    const fields=[load(low),low.shift,load(high??low),high?.shift??0,high?.bits??0,bias];
    lines.push('visit('+i+', lanes::extract('+fields.join(', ')+'), s'+factor+
      (signed?'':', m'+factor)+');');
  }
  return lines.join('\n')+'\n';
}

export function derive(source){
  // Replace the two storage adapters only. Consumers and arithmetic are unchanged.
  function replace(start,end,program){
    const i=source.indexOf('\nfn '+start),j=source.indexOf(' {\n',i);
    const k=source.indexOf('\n}\n#[inline(always)]\nfn '+end,j);
    if(i<0||j<i||k<j||source.lastIndexOf('\nfn '+start)!==i)throw Error('Unexpected storage adapter');
    source=source.slice(0,j+3)+program+source.slice(k);
  }
  replace('walk_affine<','affine<','if HIGH {\n'+body('AffineFive')+'} else {\n'+body('AffineFour')+'}');
  replace('walk_six(','read_signed_six(',body('SignedSix'));
  return source;
}
if(import.meta.main){
  const path=process.argv[2];
  writeFileSync(path,derive(readFileSync(path,'utf8')));
}
