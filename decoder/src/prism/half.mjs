// IEEE 754 binary16 storage. Decode by sign, biased exponent and
// significand. Conversion from binary32 rounds exactly once, ties to even.
const fraction=10,exponent=5,sign=1<<(fraction+exponent);
const unit=1<<fraction,mask=(1<<exponent)-1,bias=mask>>1;
export const leastNormal=2**(1-bias);
// The exponent contributes the same exact power of two for every
// significand. Share the finite exponent domain, including subnormals.
const factors=Float32Array.from({length:mask},(_,e)=>2**((e||1)-bias-fraction));
export function decodeHalf(bits){
  const e=bits>>fraction&mask,m=bits&(unit-1);
  if(e===mask)throw Error('Nonfinite binary16');
  return (bits&sign?-1:1)*(e?unit+m:m)*factors[e];
}
export function encodeHalf(values){
  if(!(values instanceof Float32Array))throw Error('Expected binary32');
  const words=new Uint32Array(values.buffer,values.byteOffset,values.length);
  const dest=new Uint16Array(values.length);
  const sourceFraction=23,sourceBias=127;
  for(let i=0;i<dest.length;i++){
    const word=words[i],mag=word&0x7fffffff;
    const e=(mag>>>sourceFraction)-sourceBias+bias;
    const shift=sourceFraction-fraction+Math.max(1-e,0);
    const raw=e>0?mag&((1<<sourceFraction)-1):1<<sourceFraction|mag&((1<<sourceFraction)-1);
    let code=0;
    if(e>=-fraction){
      const base=raw>>>shift,rem=raw&((1<<shift)-1),half=1<<(shift-1);
      code=Math.max(e,0)*unit+base+Number(rem>half||rem===half&&(base&1));
    }
    if(code>=mask*unit)throw Error('Unrepresentable binary16');
    dest[i]=(word>>>31)*sign+code;
  }
  return dest;
}
