import {extentFor} from './representation.mjs';

const price=n=>Number.isFinite(n)&&n>=0;
function check(ok){if(!ok)throw Error('Invalid representation price');}

// Prices cover one admitted operation. First use includes installation
// and execution. Prior installation is sunk for a resident offer. A
// projection's serial reuse chain has no concurrent consumers here.
export function lifetime(first,repeat,visits){
  check([first,repeat,visits].every(price));
  const micros=first+visits*repeat;
  check(price(micros));
  return micros;
}

// The worker ABI reports total row-team milliseconds, including work
// done by the publishing evaluation. Retain the unit conversion here.
export function rowPrices(rows,workers,encoded,publish,borrow){
  if(!Number.isSafeInteger(workers)||workers<1)throw Error('Unknown contraction team');
  const lanes=extentFor(rows,workers);
  const waves=Math.ceil(rows/lanes);
  const factor=1000*waves/rows;
  const [direct,first,repeat]=[encoded,publish,borrow].map(x=>x*factor);
  check([direct,first,repeat].every(price));
  return {direct,first,repeat};
}

// An explicitly scheduled dependency is certain, whatever its routing
// forecast. Unknown required work cannot justify an optional eviction.
// Pressure is an observed amortized restoration price in micros/byte.
export function displacement(victims,growth,pressure,exposure){
  check([growth,pressure,exposure].every(price)&&exposure<=1);
  let bytes=0,micros=0;
  for(const victim of victims){
    const {forecast,measure,next}=victim;
    const {restore,write,next:required}=measure.call(victim);
    const disclosed=[next,required].some(d=>d!=null&&d!==Infinity);
    const delayed=forecast?.returnRate?.()??null;
    const immediate=forecast?.current?forecast.p:null;
    const probability=disclosed?1:delayed===null?immediate:
      (immediate??0)+(1-(immediate??0))*delayed;
    if(write===null)return;
    if(write!==undefined){check(price(write));micros+=write;}
    if(probability!=null){
      check(price(probability)&&probability<=1);
      if(probability&&!price(restore))return;
      if(probability)micros+=probability*restore;
    }else micros+=pressure*victim.bytes;
    bytes+=victim.bytes;
  }
  // The cost of the same span cannot be charged a second time.
  micros+=Math.max(0,growth-bytes)*pressure*exposure;
  check(price(micros));
  return {micros,bytes};
}
