// Owner-clock observations only. No clock from a peer enters an interval.
// The final leaf can block publication only after all other leaves settle.
import assert from 'node:assert/strict';
import {instrument as phases,clocks as inherited} from '../leaf-join/phase.mjs';
export const labels=['Ahead','ResidentProof','Owner','Peer'];
export const counters=['grantSliceUs','grantIssueUs','grantLeaves','demandSliceUs','demandLeaves',
  'issuedLeaves','joinedLeaves','lastReadUs','lastCheckUs','allLeafUs',
  ...labels.flatMap(k=>[k+'Last',k+'TailUs'])];
export const clocks={...inherited,...Object.fromEntries(counters.map(k=>[
  'vtensor.frontier.'+k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()).replace(/^_/,''),k]))};
function edit(source,key,value){
  assert.equal(source.split(key).length,2,key);
  return source.replace(key,()=>value);
}
export function transport(source){
  const change=(k,v)=>{source=edit(source,k,v);};
  const projected=source.includes('stats.requestedViews++');
  change('const stats={','const stats={'+counters.map(k=>k+':0,').join(''));
  if(projected){
    change('const {relative}=span;', 'const {relative}=span;const tSlice=performance.now();');
    change('return new Uint8Array(await read(blob));', 'stats.demandLeaves++;stats.demandSliceUs+=Math.round((performance.now()-tSlice)*1000);return new Uint8Array(await read(blob));');
  }
  change('const relative=i*stride;','const relative=i*stride;const sliceStart=performance.now();');
  change('const inflight=',`const issuedAt=performance.now();
      stats.grantLeaves++;
      stats.grantSliceUs+=Math.round((issuedAt-sliceStart)*1000);
      const inflight=`);
  change('stats.issuedBytes+=stride;',`stats.issuedBytes+=stride;
      stats.issuedLeaves++;
      stats.grantIssueUs+=Math.round((performance.now()-issuedAt)*1000);`);
  change('stats.joinedBytes+=stride;','stats.joinedLeaves++;stats.joinedBytes+=stride;');
  return source;
}
export function instrument(text){
  let source=phases(text);
  const change=(k,v)=>{source=edit(source,k,v);};
  change('const known = new Map();',`const known = new Map();
  const watch=ahead.stats;
  let terminal,tailStart,lastArrival,lastAccepted;
  const mark=(kind,arrival)=>{
    terminal=kind;
    tailStart=lastAccepted??dispatched;
    lastArrival=arrival;
    lastAccepted=performance.now();
  };`);
  if(source.includes('const blob=Blob.prototype.slice.call(source,relative,relative+stride);'))change('const blob=Blob.prototype.slice.call(source,relative,relative+stride);',`const tSlice=performance.now();
      const blob=Blob.prototype.slice.call(source,relative,relative+stride);
      watch.demandLeaves++;watch.demandSliceUs+=Math.round((performance.now()-tSlice)*1000);`);
  change('const reads = await Promise.allSettled','const dispatched=performance.now();const reads = await Promise.allSettled');
  change('lastRead=performance.now();tail=0;',`lastRead=performance.now();tail=0;
      const arrival=lastRead;
      let kind='ResidentProof';`);
  change('hashMicros+=verifiedLeaf.micros;',`hashMicros+=verifiedLeaf.micros;
        kind=spans.get(key).verified?'Ahead':verifiedLeaf.bytes?'Owner':'Peer';`);
  change('known.set(key,grant);','known.set(key,grant);mark(kind,arrival);');
  change('ahead.stats.transportWaitMicros+=',`if(terminal){
    const split=Math.max(tailStart,lastArrival);
    watch[terminal+'Last']++;
    watch[terminal+'TailUs']+=Math.round((lastAccepted-tailStart)*1000);
    watch.lastReadUs+=Math.round((split-tailStart)*1000);
    watch.lastCheckUs+=Math.round((lastAccepted-split)*1000);
    watch.allLeafUs+=Math.round((lastAccepted-dispatched)*1000);
  }
  ahead.stats.transportWaitMicros+=`);
  return source;
}
