// Account for literal data separately from the codebook address domain.
// Another entry point may still bind the same table after this rewrite.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {lower} from './lower.mjs';

export function literals(binary){
  const {proof:{grid,magnitudeBytes,sign,domains,code}}=lower();
  const table=readFileSync(new URL('../../prism/products/grid.bin',import.meta.url)).subarray(0,magnitudeBytes);
  const signed=Buffer.alloc(table.length*sign);
  for(let i=0;i<signed.length;i++){
    const lane=i%grid,word=Math.floor(i/grid);
    const value=table[Math.floor(word/sign)*grid+lane];
    signed[i]=word%sign & (1<<lane)?-value:value;
  }
  function bytes(pattern){
    let start=0,total=0;
    while((start=binary.indexOf(pattern,start))>=0){
      total+=pattern.length;
      start+=pattern.length;
    }
    return total;
  }
  return {module:createHash('sha256').update(binary).digest('hex'),fileBytes:binary.length,
    magnitudeLiteralBytes:bytes(table),signedLiteralBytes:bytes(signed),translatedLiteralBytes:bytes(signed.map((x,i)=>{
      const {origin,step}=domains[Number(i>=code*sign*grid)];
      return ((x<<24>>24)+origin)/step;
    }))};
}
if(import.meta.main)console.log(JSON.stringify(process.argv.slice(2).map(f=>literals(readFileSync(f))),null,2));
