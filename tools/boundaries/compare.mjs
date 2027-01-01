import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {report} from '../placement/compare.mjs';
import {identity} from '../../src/prism/intent.mjs';
import reference from '../../prism/placement/observations.json' with {type:'json'};
import coverage from '../../prism/residence/coverage.json' with {type:'json'};
import {extent} from './site.mjs';

export function compare(control,candidate){
  const prior=report(control),next=report(candidate);
  assert.deepEqual(prior,reference.at(-1));
  assert.equal(next.frames,prior.frames);
  assert.equal(identity(control.headers),coverage.rewritten);
  assert.deepEqual(control.headers,candidate.headers);
  const spans=control.headers.map(({dataStart,items,size})=>items.map(([,a],i)=>({
    start:dataStart+a,end:i+1===items.length?size:dataStart+items[i+1][1]})));
  let reduced=0;
  const proof=control.layout.map(([i,a,n,length,,,,payload,view],j)=>{
    const [id,start,requested,bytes,,,,received,bound]=candidate.layout[j];
    assert.deepEqual([id,start,requested],[i,a,n]);
    const {upper}=extent(spans[i],a,control.headers[i].size,n);
    // The previous grant includes the existing verification boundary.
    assert.equal(bytes,Math.min(length,upper-a));
    assert(bytes>0);
    if(bytes===length)assert.deepEqual([received,bound],[payload,view]);
    else reduced++;
    return [i,a,n,length,bytes];
  });
  return {prior,next,requests:identity(proof),reduced,identifyMicros:[control.stats.identifyMicros,candidate.stats.identifyMicros]};
}
if(import.meta.main){
  const [a,b,c,d]=process.argv.slice(2).map(file=>JSON.parse(readFileSync(file)));
  console.log(JSON.stringify([compare(b,a),compare(c,d)],null,2));
}
