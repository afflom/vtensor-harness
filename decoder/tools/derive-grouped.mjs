import {readFileSync,writeFileSync} from 'node:fs';
import {compactAffine,compactSigned} from './compact-grouped.mjs';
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

export function derive(source,form='unrolled'){
  if(!['unrolled','compact'].includes(form))throw Error('Unexpected storage adapter');
  const unrolled=form==='unrolled';
  for(const [marker,value] of [
    ['// @affine',unrolled?'if HIGH {\n'+body('AffineFive')+'} else {\n'+body('AffineFour')+'}':compactAffine()],
    ['// @signed',unrolled?body('SignedSix'):compactSigned()]
  ]){
    if(source.split(marker).length!==2)throw Error('Unexpected storage adapter');
    source=source.replace(marker,value);
  }
  return source;
}
if(import.meta.main){
  const path=process.argv[2];
  writeFileSync(path,derive(readFileSync(path,'utf8'),process.argv[3]));
}
